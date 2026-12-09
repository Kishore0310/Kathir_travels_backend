import { Body, Controller, Get, Param, Patch, Post, Query, Sse, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { BookingStatus, DriverApproval, Prisma, VehicleCategory, BookingType } from '@prisma/client';
import { IsBoolean, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { SessionGuard } from '../security/session.guard';
import { RolesGuard } from '../security/roles.guard';
import { CurrentUser, RequirePermissions, RequireRoles } from '../security/security.decorators';
import type { AuthPrincipal } from '../security/security.types';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AdminService } from './admin.service';
class PageDto { @IsOptional() @Type(()=>Number) @IsInt() @Min(1) page=1; @IsOptional() @Type(()=>Number) @IsInt() @Min(1) @Max(100) limit=25; @IsOptional() @IsString() search?:string }
class AssignDto { @IsString() driverId!:string }
class VehicleAssignmentDto { @IsString() vehicleId!:string }
class CancelDto { @IsString() @MaxLength(500) reason!:string }
class ManualBookingDto { @IsString() customerName!:string; @Matches(/^(?:\+91)?[6-9]\d{9}$/) mobile!:string; @IsEnum(BookingType) type!:BookingType; @IsString() pickup!:string; @IsString() drop!:string; @IsString() pickupAt!:string; @IsOptional() @IsString() returnAt?:string; @Type(()=>Number) @IsInt() @Min(1) passengerCount!:number; @IsString() luggageRequirement!:string; @IsEnum(VehicleCategory) category!:VehicleCategory; @IsString() quoteId!:string }
class DriverDto { @IsString() @MaxLength(30) driverCode!:string; @IsString() @MaxLength(120) name!:string; @IsString() phone!:string; @IsString() @MaxLength(60) licenseNumber!:string; @IsOptional() @IsString() email?:string }
class DriverUpdateDto { @IsOptional() @IsString() @MaxLength(120) name?:string; @IsOptional() @IsString() phone?:string; @IsOptional() @IsString() email?:string; @IsOptional() @IsString() licenseNumber?:string; @IsOptional() @IsString() @MaxLength(500) profilePhotoUrl?:string }
class ActiveDto { @IsBoolean() isActive!:boolean }
class DocumentDto { @IsString() @MaxLength(40) type!:string; @IsString() @MaxLength(500) objectKey!:string; @IsOptional() @IsString() expiresAt?:string }
class VerifyDto { @IsBoolean() verified!:boolean }
class VehicleStatusDto { @IsIn(['CLEAR','SERVICE_DUE','IN_REPAIR']) maintenanceStatus!:string; @IsOptional() @IsBoolean() isActive?:boolean }
class ApprovalDto { @IsEnum(DriverApproval) approval!:DriverApproval }
class VehicleDto { @IsString() registration!:string; @IsEnum(VehicleCategory) category!:VehicleCategory; @IsString() makeModel!:string; @Type(()=>Number) @IsInt() @Min(1) passengerCapacity!:number; @Type(()=>Number) @IsInt() @Min(0) luggageCapacity!:number; @IsOptional() @IsBoolean() isActive?:boolean }
class FareRuleDto { @IsString() @MaxLength(100) name!:string; @IsEnum(BookingType) bookingType!:BookingType; @IsEnum(VehicleCategory) category!:VehicleCategory; @Type(()=>Number) @IsNumber() @Min(0) baseFare!:number; @Type(()=>Number) @IsNumber() @Min(0) perKm!:number; @IsOptional() @Type(()=>Number) @IsNumber() perMinute=0; @IsOptional() @Type(()=>Number) @IsNumber() hourlyRate=0; @IsOptional() @Type(()=>Number) @IsNumber() waitingPerHour=0; @IsOptional() @Type(()=>Number) @IsNumber() driverAllowance=0; @IsOptional() @Type(()=>Number) @IsNumber() tollEstimate=0; @IsOptional() @Type(()=>Number) @IsNumber() parkingEstimate=0; @IsOptional() @Type(()=>Number) @IsNumber() taxPercent=0; @IsOptional() @Type(()=>Number) @IsNumber() discountPercent=0; @IsOptional() @Type(()=>Number) @IsNumber() driverCommissionPercent=20; @IsOptional() @Type(()=>Number) @IsNumber() minimumFare=0; @IsOptional() @IsBoolean() isActive=true }
@ApiTags('admin') @Controller('admin') @UseGuards(SessionGuard,RolesGuard) @RequireRoles('ADMIN','SUPPORT','FINANCE','DISPATCH')
export class AdminController {
 constructor(private readonly service:AdminService,private readonly realtime:RealtimeGateway){}
 @Sse('events') @SkipThrottle() @RequirePermissions('dashboard.read') events(){return this.realtime.streamAdmin()}
 @Get('dashboard') @RequirePermissions('dashboard.read') dashboard(){return this.service.dashboard()}
 @Get('bookings') @RequirePermissions('bookings.read') bookings(@Query() q:PageDto,@Query('status') status?:string,@Query('type') type?:string,@Query('from') from?:string,@Query('to') to?:string){return this.service.bookings({...q,status,type,from,to})}
 @Post('bookings/manual') @RequirePermissions('bookings.create') manual(@Body() dto:ManualBookingDto,@CurrentUser() actor:AuthPrincipal){return this.service.manualBooking(dto,actor)}
 @Get('bookings/:reference') @RequirePermissions('bookings.read') booking(@Param('reference') ref:string){return this.service.booking(ref)}
 @Post('bookings/:reference/cancel') @RequirePermissions('bookings.cancel') cancel(@Param('reference') ref:string,@Body() dto:CancelDto,@CurrentUser() actor:AuthPrincipal){return this.service.cancelBooking(ref,dto.reason,actor)}
 @Post('bookings/:reference/assign') @RequirePermissions('dispatch.assign') assign(@Param('reference') ref:string,@Body() dto:AssignDto,@CurrentUser() actor:AuthPrincipal){return this.service.assign(ref,dto.driverId,actor)}
 @Get('drivers') @RequirePermissions('drivers.read') drivers(@Query() q:PageDto){return this.service.drivers(q.page,q.limit,q.search)}
 @Post('drivers') @RequirePermissions('drivers.write') createDriver(@Body() dto:DriverDto,@CurrentUser() actor:AuthPrincipal){return this.service.createDriver(dto,actor)}
 @Patch('drivers/:id') @RequirePermissions('drivers.write') updateDriver(@Param('id') id:string,@Body() dto:DriverUpdateDto,@CurrentUser() actor:AuthPrincipal){return this.service.updateDriver(id,dto,actor)}
 @Patch('drivers/:id/active') @RequirePermissions('drivers.write') active(@Param('id') id:string,@Body() dto:ActiveDto,@CurrentUser() actor:AuthPrincipal){return this.service.setDriverActive(id,dto.isActive,actor)}
 @Get('drivers/:id/trips') @RequirePermissions('drivers.read') driverTrips(@Param('id') id:string,@Query() q:PageDto){return this.service.driverTrips(id,q.page,q.limit)}
 @Post('drivers/:id/documents') @RequirePermissions('drivers.write') driverDocument(@Param('id') id:string,@Body() dto:DocumentDto,@CurrentUser() actor:AuthPrincipal){return this.service.addDriverDocument(id,dto,actor)}
 @Patch('drivers/documents/:documentId/verify') @RequirePermissions('drivers.approve') verifyDriverDocument(@Param('documentId') id:string,@Body() dto:VerifyDto,@CurrentUser() actor:AuthPrincipal){return this.service.verifyDriverDocument(id,dto.verified,actor)}
 @Patch('drivers/:id/approval') @RequirePermissions('drivers.approve') approve(@Param('id') id:string,@Body() dto:ApprovalDto,@CurrentUser() actor:AuthPrincipal){return this.service.approveDriver(id,dto.approval,actor)}
 @Post('drivers/:id/vehicle') @RequirePermissions('fleet.assign') assignVehicle(@Param('id') id:string,@Body() dto:VehicleAssignmentDto,@CurrentUser() actor:AuthPrincipal){return this.service.assignVehicle(id,dto.vehicleId,actor)}
 @Get('fleet/vehicles') @RequirePermissions('fleet.read') vehicles(){return this.service.vehicles()}
 @Post('fleet/vehicles') @RequirePermissions('fleet.write') createVehicle(@Body() dto:VehicleDto,@CurrentUser() actor:AuthPrincipal){return this.service.createVehicle(dto as Prisma.VehicleCreateInput,actor)}
 @Patch('fleet/vehicles/:id') @RequirePermissions('fleet.write') updateVehicle(@Param('id') id:string,@Body() dto:Partial<VehicleDto>,@CurrentUser() actor:AuthPrincipal){return this.service.updateVehicle(id,dto as Prisma.VehicleUpdateInput,actor)}
 @Patch('fleet/vehicles/:id/status') @RequirePermissions('fleet.write') vehicleStatus(@Param('id') id:string,@Body() dto:VehicleStatusDto,@CurrentUser() actor:AuthPrincipal){return this.service.setVehicleStatus(id,dto.maintenanceStatus,dto.isActive,actor)}
 @Post('fleet/vehicles/:id/documents') @RequirePermissions('fleet.write') vehicleDocument(@Param('id') id:string,@Body() dto:DocumentDto,@CurrentUser() actor:AuthPrincipal){return this.service.addVehicleDocument(id,dto,actor)}
 @Patch('fleet/vehicle-documents/:documentId/verify') @RequirePermissions('fleet.write') verifyVehicleDocument(@Param('documentId') id:string,@Body() dto:VerifyDto,@CurrentUser() actor:AuthPrincipal){return this.service.verifyVehicleDocument(id,dto.verified,actor)}
 @Get('pricing/rules') @RequirePermissions('pricing.read') pricing(){return this.service.fareRules()}
 @Post('pricing/rules') @RequirePermissions('pricing.write') createRule(@Body() dto:FareRuleDto,@CurrentUser() actor:AuthPrincipal){return this.service.upsertFareRule(undefined,dto as unknown as Prisma.FareRuleUncheckedCreateInput,actor)}
 @Patch('pricing/rules/:id') @RequirePermissions('pricing.write') updateRule(@Param('id') id:string,@Body() dto:FareRuleDto,@CurrentUser() actor:AuthPrincipal){return this.service.upsertFareRule(id,dto as unknown as Prisma.FareRuleUncheckedCreateInput,actor)}
 @Get('finance/transactions') @RequirePermissions('finance.read') transactions(@Query() q:PageDto){return this.service.transactions(q.page,q.limit)}
 @Get('finance/earnings') @RequirePermissions('finance.read') earnings(@Query() q:PageDto){return this.service.earnings(q.page,q.limit)}
}
