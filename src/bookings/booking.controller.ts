import { Body, Controller, ForbiddenException, Get, Headers, Param, Post, Query, Req, Sse, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { BookingService } from './booking.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { Public } from '../security/security.decorators';
import { SessionGuard } from '../security/session.guard';
import { RolesGuard } from '../security/roles.guard';
import { CurrentUser, RequirePermissions, RequireRoles } from '../security/security.decorators';
import { UserRole } from '@prisma/client';
import type { AuthPrincipal } from '../security/security.types';
import { CUSTOMER_COOKIE, parseCookies, SessionService } from '../security/session.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { IsString, MinLength } from 'class-validator';
class BookingLookupDto { @IsString() @MinLength(10) phone!:string; @IsString() @MinLength(20) verificationToken!:string }
@ApiTags('bookings')
@Controller({path:'bookings',version:'1'})
export class BookingController {
 constructor(private readonly bookings:BookingService,private readonly sessions:SessionService,private readonly realtime:RealtimeGateway){}
 private async resolveOptionalUser(req:Request):Promise<AuthPrincipal|undefined>{
  const cookies=parseCookies(req.headers.cookie);
  const bearer=req.headers.authorization?.startsWith('Bearer ')?req.headers.authorization.slice(7):undefined;
  const token=bearer??cookies[CUSTOMER_COOKIE];
  if(!token)return undefined;
  try{return await this.sessions.validate(token)}catch{return undefined}
 }
 @Public() @Post() @ApiOperation({summary:'Create a booking for an authenticated customer or verified guest'})
 async create(@Body() dto:CreateBookingDto,@Headers('idempotency-key') key?:string,@Req() req?:Request){
  const user=req?await this.resolveOptionalUser(req):undefined;
  if(user&&user.role!==UserRole.CUSTOMER){
   throw new ForbiddenException('Drivers and staff cannot book customer rides from this portal.');
  }
  return this.bookings.createGuest(dto,key??'',user);
 }
 @Public() @Post(':reference') @ApiOperation({summary:'Retrieve a booking after verifying booking phone by OTP'}) lookup(@Param('reference') reference:string,@Body() dto:BookingLookupDto){return this.bookings.lookupGuest(reference,dto.phone,dto.verificationToken)}
 @Public() @Get(':reference/live') @SkipThrottle() @ApiOperation({summary:'Retrieve updated verified booking status using live stream token'}) live(@Param('reference') reference:string,@Query('token') token?:string){return this.bookings.getLiveBooking(reference,token)}
 @Public() @Sse(':reference/events') @SkipThrottle() @ApiOperation({summary:'Stream real-time status & location updates for a verified booking'}) events(@Param('reference') reference:string,@Query('token') token?:string){if(!this.realtime.verifyBookingStreamToken(reference,token))throw new ForbiddenException('A valid booking live stream token is required.');return this.realtime.streamBookingByReference(reference)}
 @UseGuards(SessionGuard,RolesGuard) @RequireRoles(UserRole.ADMIN,UserRole.SUPPORT,UserRole.DISPATCH) @RequirePermissions('bookings.read') @Get(':id/internal') getInternal(@Param('id') id:string){return this.bookings.findById(id)}
}
