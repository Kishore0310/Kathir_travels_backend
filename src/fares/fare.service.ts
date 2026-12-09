import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { BookingType, Prisma, VehicleCategory } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../database/prisma.module';
import { digest } from '../security/session.service';
import { FareEstimateDto, normalizeBookingType } from './dto/fare-estimate.dto';
import { RouteEstimatorService } from './route-estimator.service';

@Injectable()
export class FareService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly routes: RouteEstimatorService,
    private readonly config: ConfigService,
  ) {}

  async listStandardTrips() {
    if (!this.prisma.standardTrip) return [];
    const rows = await this.prisma.standardTrip.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
    return rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      pickup: row.pickup,
      drop: row.drop,
      bookingType: row.bookingType,
      category: row.category,
      sedanFare: Number(row.sedanFare),
    }));
  }

  private async findMatchingStandardTrip(dto: FareEstimateDto) {
    if (!this.prisma.standardTrip) return null;
    const trips = await this.prisma.standardTrip.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
    if (!trips.length) return null;

    if (dto.standardTripSlug) {
      const bySlug = trips.find((t) => t.slug === dto.standardTripSlug?.trim().toLowerCase());
      if (bySlug) return bySlug;
    }

    const pickupText = dto.pickup.trim().toLowerCase();
    const dropText = dto.drop.trim().toLowerCase();
    const combined = `${pickupText} ${dropText}`;

    // Disambiguate airport drop vs airport pickup before generic keyword check.
    if (dropText.includes('airport') && !pickupText.includes('airport')) {
      const airportDrop = trips.find((t) => t.slug === 'airport-drop');
      if (airportDrop) return airportDrop;
    }
    if (pickupText.includes('airport') && !dropText.includes('airport')) {
      const airportPickup = trips.find((t) => t.slug === 'airport-pickup');
      if (airportPickup) return airportPickup;
    }

    for (const trip of trips) {
      if (trip.slug === 'airport-drop' || trip.slug === 'airport-pickup') {
        if (trip.keywords.some((kw) => combined.includes(kw.toLowerCase()))) return trip;
        continue;
      }
      if (
        dropText.includes(trip.name.toLowerCase()) ||
        pickupText.includes(trip.name.toLowerCase()) ||
        trip.keywords.some((kw) => combined.includes(kw.toLowerCase()))
      ) {
        return trip;
      }
    }
    return null;
  }

  async estimate(dto: FareEstimateDto) {
    let bookingType: BookingType;
    try {
      bookingType = normalizeBookingType(dto.type);
    } catch {
      throw new UnprocessableEntityException('Trip type is not supported.');
    }

    const category = dto.category ?? (dto.vehicleId?.toUpperCase() as VehicleCategory);
    if (!Object.values(VehicleCategory).includes(category)) {
      throw new UnprocessableEntityException('Vehicle category is not supported.');
    }
    if (category === VehicleCategory.SUV) {
      throw new UnprocessableEntityException(
        'SUV pricing is provided on request. Please call +91 93448 44496 or choose Sedan for instant booking.',
      );
    }
    if (category === VehicleCategory.PREMIUM) {
      throw new UnprocessableEntityException('Only Sedan and SUV vehicles are available.');
    }

    const matchedTrip = await this.findMatchingStandardTrip(dto);
    if (matchedTrip) {
      const total = Number(matchedTrip.sedanFare);
      const breakdown = {
        base: total,
        distance: 0,
        time: 0,
        waiting: 0,
        allowance: 0,
        toll: 0,
        parking: 0,
        discount: 0,
        taxes: 0,
        total,
        currency: 'INR',
        distanceKm: 0,
        durationMins: 0,
        routeSource: 'STANDARD_TRIP',
        estimated: false,
        isStandardTrip: true,
        standardTripSlug: matchedTrip.slug,
        standardTripName: matchedTrip.name,
        perKmRate: 12,
        pickup: dto.pickup,
        drop: dto.drop,
        pickupLat: 0,
        pickupLng: 0,
        dropLat: 0,
        dropLng: 0,
        driverCommissionPercent: 20,
        bookingType,
        category,
      };
      const quoteId = randomUUID();
      const ttl = Number(this.config.get('PRICE_QUOTE_TTL_SECONDS', 900));
      const expiresAt = new Date(Date.now() + ttl * 1000);
      await this.prisma.fareQuote.create({
        data: {
          id: quoteId,
          tokenHash: digest(quoteId),
          bookingType,
          category,
          distanceKm: 0,
          durationMins: 0,
          breakdown,
          total,
          expiresAt,
        },
      });
      return {
        quoteId,
        base: total,
        distance: 0,
        time: 0,
        waiting: 0,
        allowance: 0,
        toll: 0,
        parking: 0,
        discount: 0,
        taxes: 0,
        total,
        distanceKm: 0,
        durationMins: 0,
        estimated: false,
        isStandardTrip: true,
        standardTripSlug: matchedTrip.slug,
        standardTripName: matchedTrip.name,
        perKmRate: 12,
        expiresAt: expiresAt.toISOString(),
      };
    }

    const rule = await this.prisma.fareRule.findFirst({
      where: {
        bookingType,
        category,
        isActive: true,
        effectiveFrom: { lte: new Date() },
        OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: new Date() } }],
      },
      orderBy: { effectiveFrom: 'desc' },
    });
    if (!rule) {
      throw new NotFoundException('No active fare rule is configured for this vehicle and trip.');
    }
    if (bookingType === BookingType.HOURLY && !dto.hours) {
      throw new UnprocessableEntityException('Rental duration is required for hourly trips.');
    }

    const route = await this.routes.estimate(dto.pickup, dto.drop);
    const multiplier = bookingType === BookingType.OUTSTATION_ROUND_TRIP ? 2 : 1;
    const distanceKm = Number((route.distanceKm * multiplier).toFixed(2));
    const durationMins = route.durationMins * multiplier;
    const base = Number(rule.baseFare);
    const distance = Number((distanceKm * Number(rule.perKm)).toFixed(2));
    const time =
      bookingType === BookingType.HOURLY
        ? Number((Number(rule.hourlyRate) * (dto.hours ?? 0)).toFixed(2))
        : Number((durationMins * Number(rule.perMinute)).toFixed(2));
    const waiting = 0;
    const allowance = Number(rule.driverAllowance);
    const toll = Number(rule.tollEstimate);
    const parking = Number(rule.parkingEstimate);
    const beforeDiscount = base + distance + time + waiting + allowance + toll + parking;
    const discount = Number(((beforeDiscount * Number(rule.discountPercent)) / 100).toFixed(2));
    const taxable = Math.max(0, beforeDiscount - discount);
    const taxes = Number(((taxable * Number(rule.taxPercent)) / 100).toFixed(2));
    const total = Number(Math.max(Number(rule.minimumFare), taxable + taxes).toFixed(2));

    const breakdown = {
      base,
      distance,
      time,
      waiting,
      allowance,
      toll,
      parking,
      discount,
      taxes,
      total,
      currency: 'INR',
      distanceKm,
      durationMins,
      routeSource: route.source,
      estimated: true,
      isStandardTrip: false,
      perKmRate: Number(rule.perKm),
      pickup: dto.pickup,
      drop: dto.drop,
      pickupLat: route.origin.latitude,
      pickupLng: route.origin.longitude,
      dropLat: route.destination.latitude,
      dropLng: route.destination.longitude,
      driverCommissionPercent: Number(rule.driverCommissionPercent),
      bookingType,
      category,
    };

    const quoteId = randomUUID();
    const ttl = Number(this.config.get('PRICE_QUOTE_TTL_SECONDS', 900));
    const expiresAt = new Date(Date.now() + ttl * 1000);
    await this.prisma.fareQuote.create({
      data: {
        id: quoteId,
        tokenHash: digest(quoteId),
        bookingType,
        category,
        distanceKm,
        durationMins,
        breakdown,
        total,
        expiresAt,
      },
    });

    return {
      quoteId,
      base,
      distance,
      time,
      waiting,
      allowance,
      toll,
      parking,
      discount,
      taxes,
      total,
      distanceKm,
      durationMins,
      estimated: true,
      isStandardTrip: false,
      perKmRate: Number(rule.perKm),
      expiresAt: expiresAt.toISOString(),
    };
  }

  async getValidQuote(id: string, tx: Prisma.TransactionClient = this.prisma) {
    const quote = await tx.fareQuote.findUnique({ where: { id } });
    if (!quote || quote.expiresAt <= new Date() || quote.consumedAt) {
      throw new UnprocessableEntityException(
        'Fare quote has expired or was already used. Please request a new estimate.',
      );
    }
    return quote;
  }
}
