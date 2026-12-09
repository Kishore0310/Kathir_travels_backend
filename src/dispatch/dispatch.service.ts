import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { AssignmentStatus, BookingStatus, Prisma } from '@prisma/client';
import type { Queue } from 'bullmq';
import { PrismaService } from '../database/prisma.module';
import { AuditService } from '../security/audit.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { tryEnqueue } from '../common/safe-queue';

@Injectable()
export class DispatchService {
  private readonly logger = new Logger(DispatchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeGateway,
    @InjectQueue('dispatch') private readonly queue: Queue,
  ) {}

  async assignNext(bookingId: string) {
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { contact: true } });
    if (!booking || booking.status !== BookingStatus.CONFIRMED) return { assigned: false, reason: 'booking-not-dispatchable' };

    const candidates = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT d."id" FROM "Driver" d
      JOIN "Vehicle" v ON v."id" = d."vehicleId"
      LEFT JOIN LATERAL (
        SELECT dl."latitude", dl."longitude" FROM "DriverLocation" dl
        WHERE dl."driverId" = d."id" ORDER BY dl."recordedAt" DESC LIMIT 1
      ) loc ON TRUE
      WHERE d."approval" = 'APPROVED' AND d."isOnline" = TRUE AND v."isActive" = TRUE AND v."availability" = 'AVAILABLE'
        AND v."category" = ${booking.category}::"VehicleCategory" AND v."passengerCapacity" >= ${booking.passengerCount}
        AND NOT EXISTS (
          SELECT 1 FROM "Booking" b WHERE b."assignedDriverId" = d."id" AND b."id" <> ${bookingId}::uuid
            AND b."status" IN ('DRIVER_ASSIGNED','DRIVER_ARRIVING','DRIVER_ARRIVED','IN_PROGRESS')
            AND b."pickupAt" BETWEEN ${new Date(booking.pickupAt.getTime() - 3 * 60 * 60_000)} AND ${new Date(booking.pickupAt.getTime() + 3 * 60 * 60_000)}
        )
        AND NOT EXISTS (
          SELECT 1 FROM "DriverAssignment" a JOIN "Booking" ab ON ab."id" = a."bookingId"
          WHERE a."driverId" = d."id" AND a."status" = 'OFFERED'
            AND ab."pickupAt" BETWEEN ${new Date(booking.pickupAt.getTime() - 3 * 60 * 60_000)} AND ${new Date(booking.pickupAt.getTime() + 3 * 60 * 60_000)}
        )
        AND NOT EXISTS (
          SELECT 1 FROM "DriverAssignment" a WHERE a."bookingId" = ${bookingId}::uuid AND a."driverId" = d."id" AND a."status" IN ('REJECTED','TIMED_OUT')
        )
      ORDER BY CASE WHEN loc."latitude" IS NULL OR loc."longitude" IS NULL THEN 1 ELSE 0 END,
        (6371000 * ACOS(LEAST(1.0, GREATEST(-1.0, COS(RADIANS(${Number(booking.pickupLat)})) * COS(RADIANS(loc."latitude")) * COS(RADIANS(loc."longitude") - RADIANS(${Number(booking.pickupLng)})) + SIN(RADIANS(${Number(booking.pickupLat)})) * SIN(RADIANS(loc."latitude")))))) ASC NULLS LAST
      LIMIT 20
    `);

    for (const candidate of candidates) {
      try {
        const assignment = await this.prisma.$transaction(
          async (tx) => {
            await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Booking" WHERE "id" = ${bookingId}::uuid FOR UPDATE`);
            const current = await tx.booking.findUnique({ where: { id: bookingId } });
            if (!current || current.status !== BookingStatus.CONFIRMED) return null;
            const driver = await tx.driver.findUnique({ where: { id: candidate.id }, include: { user: true, vehicle: true } });
            if (!driver || driver.approval !== 'APPROVED' || !driver.isOnline || !driver.vehicle || driver.vehicle.availability !== 'AVAILABLE') return null;
            const prior = await tx.driverAssignment.findUnique({ where: { bookingId_driverId: { bookingId, driverId: driver.id } } });
            if (prior && (prior.status === AssignmentStatus.REJECTED || prior.status === AssignmentStatus.TIMED_OUT)) return null;
            const expiresAt = new Date(Date.now() + 30 * 60_000);
            const offer = await tx.driverAssignment.upsert({
              where: { bookingId_driverId: { bookingId, driverId: driver.id } },
              create: { bookingId, driverId: driver.id, status: AssignmentStatus.OFFERED, expiresAt },
              update: { status: AssignmentStatus.OFFERED, offeredAt: new Date(), respondedAt: null, expiresAt },
            });
            return { offer, driver };
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
        if (!assignment) continue;
        this.realtime.sendDriverRequest(assignment.driver.id, {
          id: bookingId,
          bookingId,
          reference: booking.reference,
          status: 'requested',
          pickup: booking.pickupAddress,
          destination: booking.dropAddress,
          drop: booking.dropAddress,
          pickupAt: booking.pickupAt.toISOString(),
          passengerCount: booking.passengerCount,
          passengerName: booking.contact.name,
          vehicle: booking.category,
          estimatedFare: Number(booking.totalFare),
          expiresAt: assignment.offer.expiresAt.toISOString(),
        });
        await tryEnqueue(this.queue, 'assignment-timeout', { assignmentId: assignment.offer.id }, { delay: 30 * 60_000, removeOnComplete: 1000, removeOnFail: 5000 }, this.logger);
        return { assigned: true, driverId: assignment.driver.id, assignmentId: assignment.offer.id };
      } catch (error) {
        this.logger.warn({ err: error, bookingId, driverId: candidate.id }, 'Dispatch candidate unavailable; trying next driver');
      }
    }
    return { assigned: false, reason: 'no-eligible-driver' };
  }

  async respond(driverId: string, bookingId: string, accept: boolean) {
    const assignment = await this.prisma.driverAssignment.findUnique({
      where: { bookingId_driverId: { bookingId, driverId } },
      include: { booking: true, driver: { include: { user: true, vehicle: true } } },
    });
    if (!assignment || assignment.status !== AssignmentStatus.OFFERED || assignment.expiresAt <= new Date()) {
      throw new ConflictException('This trip request is no longer available.');
    }
    if (!accept) {
      await this.prisma.driverAssignment.update({
        where: { id: assignment.id },
        data: { status: AssignmentStatus.REJECTED, respondedAt: new Date() },
      });
      this.realtime.publishOperational('dispatch:rejected', { bookingId, driverId, reference: assignment.booking.reference });
      void tryEnqueue(this.queue, 'assign-booking', { bookingId }, { attempts: 4, backoff: { type: 'exponential', delay: 1000 }, removeOnComplete: 1000 }, this.logger);
      return { status: 'rejected' };
    }

    const result = await this.prisma.$transaction(
      async (tx) => {
        const lock = await tx.driverAssignment.updateMany({
          where: { id: assignment.id, status: AssignmentStatus.OFFERED, expiresAt: { gt: new Date() } },
          data: { status: AssignmentStatus.ACCEPTED, respondedAt: new Date() },
        });
        if (lock.count !== 1) throw new ConflictException('Trip request has already been answered.');
        const changed = await tx.booking.updateMany({
          where: { id: bookingId, status: BookingStatus.CONFIRMED, assignedDriverId: null },
          data: { status: BookingStatus.DRIVER_ASSIGNED, assignedDriverId: driverId, vehicleId: assignment.driver.vehicleId },
        });
        if (changed.count !== 1) throw new ConflictException('Booking has already been assigned.');
        await tx.bookingStatusEvent.create({
          data: { bookingId, fromStatus: BookingStatus.CONFIRMED, toStatus: BookingStatus.DRIVER_ASSIGNED, actorId: assignment.driver.userId, reason: 'Driver accepted dispatch request' },
        });
        await tx.driver.update({ where: { id: driverId }, data: { isOnline: false } });
        if (assignment.driver.vehicleId) {
          await tx.vehicle.update({ where: { id: assignment.driver.vehicleId }, data: { availability: 'ON_TRIP' } });
        }
        return tx.booking.findUniqueOrThrow({ where: { id: bookingId } });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    await this.audit.record({ actorId: assignment.driver.userId, action: 'dispatch.accepted', entityType: 'booking', entityId: bookingId });
    this.realtime.publishBookingStatus(result.id, result.reference, result.status, {
      driverId,
      driverName: assignment.driver.user.displayName,
      vehicleRegistration: assignment.driver.vehicle?.registration ?? null,
      userId: result.userId,
    });
    return { status: 'accepted', bookingId };
  }

  async manualAssign(bookingId: string, driverId: string, actorId: string) {
    const [booking, driver] = await Promise.all([
      this.prisma.booking.findUnique({ where: { id: bookingId }, include: { contact: true } }),
      this.prisma.driver.findUnique({ where: { id: driverId }, include: { user: true, vehicle: true } }),
    ]);
    if (!booking) throw new NotFoundException('Booking not found.');
    if (!driver || driver.approval !== 'APPROVED' || !driver.vehicle || !driver.vehicle.isActive || driver.vehicle.category !== booking.category || driver.vehicle.passengerCapacity < booking.passengerCount) {
      throw new ConflictException('Driver is not eligible for this booking.');
    }
    if (booking.status !== BookingStatus.CONFIRMED && booking.status !== BookingStatus.DRIVER_ASSIGNED) {
      throw new ConflictException('Booking cannot be assigned in its current state.');
    }

    const row = await this.prisma.$transaction(
      async (tx) => {
        const changed = await tx.booking.updateMany({
          where: { id: bookingId, status: booking.status, assignedDriverId: booking.assignedDriverId },
          data: { assignedDriverId: driverId, vehicleId: driver.vehicleId, status: BookingStatus.DRIVER_ASSIGNED },
        });
        if (changed.count !== 1) throw new ConflictException('Booking changed while it was being assigned.');
        if (booking.assignedDriverId && booking.assignedDriverId !== driverId) {
          await tx.driverAssignment.updateMany({
            where: { bookingId, driverId: booking.assignedDriverId, status: { in: [AssignmentStatus.OFFERED, AssignmentStatus.ACCEPTED] } },
            data: { status: AssignmentStatus.CANCELLED },
          });
          if (booking.vehicleId && booking.vehicleId !== driver.vehicleId) {
            await tx.vehicle.updateMany({ where: { id: booking.vehicleId, availability: 'ON_TRIP' }, data: { availability: 'AVAILABLE' } });
          }
        }
        const prior = await tx.driverAssignment.findUnique({ where: { bookingId_driverId: { bookingId, driverId } } });
        if (prior) {
          await tx.driverAssignment.update({ where: { id: prior.id }, data: { status: AssignmentStatus.ACCEPTED, respondedAt: new Date(), expiresAt: new Date() } });
        } else {
          await tx.driverAssignment.create({ data: { bookingId, driverId, status: AssignmentStatus.ACCEPTED, respondedAt: new Date(), expiresAt: new Date() } });
        }
        await tx.bookingStatusEvent.create({
          data: { bookingId, fromStatus: booking.status, toStatus: BookingStatus.DRIVER_ASSIGNED, actorId, reason: 'Manual admin assignment' },
        });
        await tx.vehicle.update({ where: { id: driver.vehicleId! }, data: { availability: 'ASSIGNED' } });
        await tx.notification.create({
          data: {
            userId: driver.userId,
            bookingId,
            channel: 'IN_APP',
            status: 'QUEUED',
            recipient: driver.user.phone,
            template: 'New ride assigned',
            payload: {
              reference: booking.reference,
              pickup: booking.pickupAddress,
              destination: booking.dropAddress,
              pickupAt: booking.pickupAt.toISOString(),
              fare: Number(booking.totalFare),
              message: `${booking.reference}: ${booking.pickupAddress} → ${booking.dropAddress} (₹${Number(booking.totalFare).toLocaleString('en-IN')})`,
            },
          },
        });
        return tx.booking.findUniqueOrThrow({ where: { id: bookingId } });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    await this.audit.record({ actorId, action: 'dispatch.manual-assignment', entityType: 'booking', entityId: bookingId, metadata: { driverId } });
    this.realtime.sendDriverAssigned(driverId, {
      id: row.id,
      bookingId: row.id,
      reference: row.reference,
      status: 'assigned',
      pickup: booking.pickupAddress,
      destination: booking.dropAddress,
      pickupAt: booking.pickupAt.toISOString(),
      passengerCount: booking.passengerCount,
      passengerName: booking.contact.name,
      passengerPhone: booking.contact.phone,
      vehicle: booking.category,
      estimatedFare: Number(booking.totalFare),
      driverId,
      driverName: driver.user.displayName,
      vehicleRegistration: driver.vehicle.registration,
      userId: row.userId,
    });
    this.realtime.publishBookingStatus(row.id, row.reference, row.status, {
      driverId,
      driverName: driver.user.displayName,
      driverPhone: driver.user.phone,
      vehicleRegistration: driver.vehicle.registration,
      userId: row.userId,
    });
    return row;
  }

  async timeout(assignmentId: string) {
    const assignment = await this.prisma.driverAssignment.findUnique({ where: { id: assignmentId } });
    if (!assignment || assignment.status !== AssignmentStatus.OFFERED) return;
    await this.prisma.driverAssignment.updateMany({ where: { id: assignmentId, status: AssignmentStatus.OFFERED }, data: { status: AssignmentStatus.TIMED_OUT, respondedAt: new Date() } });
    await this.assignNext(assignment.bookingId);
  }
}
