import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { BookingStatus, BookingType, OtpPurpose, Prisma, VehicleCategory } from '@prisma/client';
import type { Queue } from 'bullmq';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../database/prisma.module';
import { OtpService } from '../auth/otp.service';
import { FareService } from '../fares/fare.service';
import { AuditService } from '../security/audit.service';
import type { AuthPrincipal } from '../security/security.types';
import type { CreateBookingDto } from './dto/create-booking.dto';
import { assertBookingTransition } from './booking-state';
import { NotificationsService } from '../notifications/notifications.service';
import { DispatchService } from '../dispatch/dispatch.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { tryEnqueue } from '../common/safe-queue';

@Injectable()
export class BookingService {
 private readonly logger=new Logger(BookingService.name);
 constructor(private readonly prisma:PrismaService,private readonly otp:OtpService,private readonly fares:FareService,private readonly audit:AuditService,private readonly notifications:NotificationsService,private readonly dispatch:DispatchService,private readonly realtime:RealtimeGateway,@InjectQueue('dispatch') private readonly dispatchQueue:Queue){}
 private newReference(){return `KT${randomBytes(5).toString('hex').toUpperCase()}`}
 async createGuest(dto:CreateBookingDto,idempotencyKey:string,user?:AuthPrincipal){if(!idempotencyKey||idempotencyKey.length>128)throw new UnprocessableEntityException('A valid Idempotency-Key header is required.');const normalizedPhone=this.otp.normalizePhone(dto.mobile);if(!user&&!dto.verificationToken)throw new UnprocessableEntityException('Verify your mobile number or sign in before confirming.');const existing=await this.prisma.booking.findUnique({where:{idempotencyKey},include:{contact:true}});if(existing){if(existing.contact.phone!==normalizedPhone)throw new ConflictException('Idempotency key has already been used.');throw new ConflictException('This booking request was already accepted. Retrieve its details using your booking reference and phone verification.')}
  if(dto.pickupAt<=new Date().toISOString())throw new UnprocessableEntityException('Pickup time must be in the future.');if(dto.type===BookingType.OUTSTATION_ROUND_TRIP&&!dto.returnAt)throw new UnprocessableEntityException('A return date is required for round trips.');if(dto.returnAt&&new Date(dto.returnAt)<=new Date(dto.pickupAt))throw new UnprocessableEntityException('Return time must be after pickup.');
  const quote=await this.fares.getValidQuote(dto.quoteId);if(quote.bookingType!==dto.type||quote.category!==dto.category)throw new UnprocessableEntityException('Fare quote does not match the selected trip.');const breakdown=quote.breakdown as Record<string,unknown>;if(String(breakdown.pickup).trim().toLowerCase()!==dto.pickup.trim().toLowerCase()||String(breakdown.drop).trim().toLowerCase()!==dto.drop.trim().toLowerCase())throw new UnprocessableEntityException('Fare quote does not match the requested route.');const capacity=await this.prisma.vehicle.count({where:{category:dto.category,isActive:true,maintenanceStatus:'CLEAR',passengerCapacity:{gte:dto.passengerCount}}});if(!capacity)throw new ConflictException('No suitable vehicles are available for this trip.');
  try{const booking=await this.prisma.$transaction(async tx=>{if(dto.verificationToken){await this.otp.consumeGrantTx(tx,dto.verificationToken,normalizedPhone,[OtpPurpose.CUSTOMER_BOOKING]);}const quoteUse=await tx.fareQuote.updateMany({where:{id:quote.id,consumedAt:null,expiresAt:{gt:new Date()}},data:{consumedAt:new Date()}});if(quoteUse.count!==1)throw new ConflictException('Fare quote has already been used.');const contact=await tx.customerContact.create({data:{name:dto.customerName.trim(),phone:normalizedPhone}});const ownerId=user?.id??(await tx.user.findUnique({where:{phone:normalizedPhone},select:{id:true}}))?.id;let reference=this.newReference();for(let i=0;i<3;i++){if(!await tx.booking.findUnique({where:{reference}}))break;reference=this.newReference()};const row=await tx.booking.create({data:{reference,idempotencyKey,contactId:contact.id,userId:ownerId,type:dto.type,status:BookingStatus.CONFIRMED,pickupAddress:dto.pickup.trim(),dropAddress:dto.drop.trim(),pickupLat:Number(breakdown.pickupLat??0),pickupLng:Number(breakdown.pickupLng??0),dropLat:Number(breakdown.dropLat??0),dropLng:Number(breakdown.dropLng??0),pickupAt:new Date(dto.pickupAt),returnAt:dto.returnAt?new Date(dto.returnAt):undefined,passengerCount:dto.passengerCount,luggageRequirement:dto.luggageRequirement,category:dto.category,fareQuoteId:quote.id,fareBreakdown:quote.breakdown as Prisma.InputJsonValue,totalFare:quote.total},include:{contact:true}});await tx.bookingStatusEvent.create({data:{bookingId:row.id,fromStatus:null,toStatus:BookingStatus.CONFIRMED,actorId:user?.id,reason:user?'Authenticated customer booking':'Guest phone verified'}});return row},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    this.realtime.publishNewBooking({
      id: booking.id,
      reference: booking.reference,
      userId: booking.userId ?? null,
      customerName: booking.contact.name,
      customerPhone: booking.contact.phone,
      pickup: booking.pickupAddress,
      drop: booking.dropAddress,
      pickupAt: booking.pickupAt.toISOString(),
      returnAt: booking.returnAt?.toISOString() ?? null,
      type: booking.type,
      category: booking.category,
      passengerCount: booking.passengerCount,
      totalFare: Number(booking.totalFare),
      status: booking.status,
      createdAt: booking.createdAt.toISOString(),
    });
    const queued=await tryEnqueue(this.dispatchQueue,'assign-booking',{bookingId:booking.id},{attempts:5,backoff:{type:'exponential',delay:1000},removeOnComplete:1000,removeOnFail:5000},this.logger);if(!queued){void this.dispatch.assignNext(booking.id).catch(error=>this.logger.warn({err:error,bookingId:booking.id},'Inline dispatch failed'))}await this.notifications.send({channel:'SMS',recipient:normalizedPhone,bookingId:booking.id,template:'booking_confirmed',payload:{reference:booking.reference,pickup:booking.pickupAddress,pickupAt:booking.pickupAt.toISOString()}}).catch(error=>this.logger.error({err:error,bookingId:booking.id},'Could not queue booking confirmation'));await this.audit.record({action:'booking.created',entityType:'booking',entityId:booking.id,metadata:{type:booking.type}});return this.publicBooking(booking)
  }catch(error){if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2002'){const row=await this.prisma.booking.findUnique({where:{idempotencyKey}});if(row)throw new ConflictException('This booking request was already accepted. Retrieve its details using your booking reference and phone verification.')}throw error}
 }
 async lookupGuest(reference:string,mobile:string,verificationToken:string){const phone=this.otp.normalizePhone(mobile);const payload=await this.prisma.$transaction(async tx=>{await this.otp.consumeGrantTx(tx,verificationToken,phone,[OtpPurpose.CUSTOMER_LOOKUP]);const booking=await tx.booking.findFirst({where:{reference:reference.toUpperCase(),contact:{phone}},include:{contact:true,vehicle:true,assignedDriver:{include:{user:true}},trip:true}});if(!booking)throw new NotFoundException('Booking not found.');return this.publicBooking(booking)});return {...payload,liveToken:this.realtime.createBookingStreamToken(payload.reference)}}
 async getLiveBooking(reference:string,token?:string){if(!this.realtime.verifyBookingStreamToken(reference,token))throw new ForbiddenException('A valid booking live stream token is required.');const booking=await this.prisma.booking.findUnique({where:{reference:reference.trim().toUpperCase()},include:{contact:true,vehicle:true,assignedDriver:{include:{user:true}},trip:true}});if(!booking)throw new NotFoundException('Booking not found.');return this.publicBooking(booking)}
 async transition(bookingId:string,to:BookingStatus,actor:AuthPrincipal,reason?:string){const result=await this.prisma.$transaction(async tx=>{const booking=await tx.booking.findUnique({where:{id:bookingId}});if(!booking)throw new NotFoundException('Booking not found.');assertBookingTransition(booking.status,to);const changed=await tx.booking.updateMany({where:{id:bookingId,status:booking.status},data:{status:to,cancelledAt:to===BookingStatus.CANCELLED?new Date():undefined}});if(changed.count!==1)throw new ConflictException('Booking status changed. Refresh and retry.');await tx.bookingStatusEvent.create({data:{bookingId,fromStatus:booking.status,toStatus:to,actorId:actor.id,reason}});return tx.booking.findUniqueOrThrow({where:{id:bookingId}})});await this.audit.record({actorId:actor.id,action:'booking.status.changed',entityType:'booking',entityId:bookingId,metadata:{status:to,reason}});return result}
 async getForDriver(bookingId:string,driverId:string){const b=await this.prisma.booking.findFirst({where:{id:bookingId,assignedDriverId:driverId},include:{contact:true,vehicle:true}});if(!b)throw new NotFoundException('Booking not found.');return {id:b.id,reference:b.reference,pickup:b.pickupAddress,destination:b.dropAddress,pickupAt:b.pickupAt,customerName:b.contact.name,customerPhone:b.contact.phone,status:b.status,type:b.type,passengerCount:b.passengerCount,luggage:b.luggageRequirement,fare:Number(b.totalFare)}}
 publicBooking(b:Prisma.BookingGetPayload<{include:{contact:true}}>&{vehicle?:{registration:string}|null;assignedDriver?:{user:{displayName:string;phone:string}}|null}){return {reference:b.reference,status:b.status,pickup:b.pickupAddress,destination:b.dropAddress,pickupAt:b.pickupAt,returnAt:b.returnAt,type:b.type,passengerCount:b.passengerCount,luggage:b.luggageRequirement,vehicleCategory:b.category,vehicleRegistration:b.vehicle?.registration??null,driver:b.assignedDriver?{name:b.assignedDriver.user.displayName,phone:b.assignedDriver.user.phone,vehicleRegistration:b.vehicle?.registration??''}:null,customerName:b.contact.name,customerPhone:`••••••${b.contact.phone.slice(-4)}`,fareBreakdown:b.fareBreakdown,estimatedFare:Number(b.totalFare),paymentStatus:b.paymentStatus}}
 async findById(id:string){return this.prisma.booking.findUnique({where:{id},include:{contact:true,vehicle:true,assignedDriver:{include:{user:true}}}})}
}
