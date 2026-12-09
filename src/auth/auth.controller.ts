import { Body, Controller, Get, Param, Patch, Post, Res, Sse, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OtpPurpose, UserRole } from '@prisma/client';
import type { Response } from 'express';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { ChangePasswordDto, LoginDto, RegisterDto, RequestOtpDto, UpdateProfileDto, VerifyOtpDto } from './dto/request-otp.dto';
import { ADMIN_COOKIE, CUSTOMER_COOKIE, DRIVER_COOKIE, SessionService } from '../security/session.service';
import { CurrentUser, Public, RequireRoles } from '../security/security.decorators';
import type { AuthPrincipal } from '../security/security.types';
import { SessionGuard } from '../security/session.guard';
import { RolesGuard } from '../security/roles.guard';
import { PrismaService } from '../database/prisma.module';
import { RealtimeGateway } from '../realtime/realtime.gateway';

@ApiTags('customer authentication')
@Controller({path:'auth',version:'1'})
export class GuestAuthController {
  constructor(private readonly auth:AuthService,private readonly sessions:SessionService){}
  @Public() @Post('register') @Throttle({default:{limit:8,ttl:60_000}}) @ApiOperation({summary:'Register a customer account with phone, email and password'})
  async register(@Body() dto:RegisterDto,@Res({passthrough:true}) res:Response){
    const result=await this.auth.registerCustomer(dto);
    res.cookie(CUSTOMER_COOKIE,result.session.token,this.sessions.cookieOptions(result.session.expiresAt));
    return result.profile;
  }
  @Public() @Post('login') @Throttle({default:{limit:10,ttl:60_000}}) @ApiOperation({summary:'Sign in with mobile number or email and password'})
  async login(@Body() dto:LoginDto,@Res({passthrough:true}) res:Response){
    const result=await this.auth.loginWithPassword(dto,[UserRole.CUSTOMER]);
    res.cookie(CUSTOMER_COOKIE,result.session.token,this.sessions.cookieOptions(result.session.expiresAt));
    return result.profile;
  }
  @UseGuards(SessionGuard) @Post('logout') @ApiOperation({summary:'Sign out current customer session'})
  async logout(@CurrentUser() user:AuthPrincipal,@Res({passthrough:true}) res:Response){
    await this.auth.logout(user.sessionId);
    res.clearCookie(CUSTOMER_COOKIE,this.sessions.cookieOptions(new Date(0)));
    return {ok:true};
  }
  @Public() @Post('otp') @Throttle({default:{limit:5,ttl:60_000}}) @ApiOperation({summary:'Send a guest customer phone verification code'}) request(@Body() dto:RequestOtpDto){return this.auth.requestGuestOtp(dto.phone,dto.purpose)}
  @Public() @Post('otp/verify') @Throttle({default:{limit:8,ttl:60_000}}) @ApiOperation({summary:'Verify a customer phone code and issue a short-lived one-use grant'}) verify(@Body() dto:VerifyOtpDto){return this.auth.verifyGuestOtp(dto)}
}
@ApiTags('customer profile')
@Controller({path:'profile',version:'1'})
@UseGuards(SessionGuard,RolesGuard)
@RequireRoles(UserRole.CUSTOMER)
export class ProfileController {
  constructor(private readonly auth:AuthService,private readonly realtime:RealtimeGateway){}
  @Sse('events') @SkipThrottle() @ApiCookieAuth('kathir_customer_session') @ApiOperation({summary:'Stream live updates for authenticated customer bookings'})
  events(@CurrentUser() user:AuthPrincipal){return this.realtime.streamCustomer(user.id)}
  @Get() @ApiCookieAuth('kathir_customer_session') @ApiOperation({summary:'Get authenticated user profile and bookings'})
  me(@CurrentUser() user:AuthPrincipal){return this.auth.getProfile(user.id)}
  @Get('bookings/:reference') @ApiCookieAuth('kathir_customer_session') @ApiOperation({summary:'Get a booking belonging to the authenticated customer'})
  booking(@CurrentUser() user:AuthPrincipal,@Param('reference') reference:string){return this.auth.getProfileBooking(user.id,reference)}
  @Patch() @ApiCookieAuth('kathir_customer_session') @ApiOperation({summary:'Update authenticated user profile'})
  update(@CurrentUser() user:AuthPrincipal,@Body() dto:UpdateProfileDto){return this.auth.updateProfile(user.id,dto)}
  @Patch('password') @ApiCookieAuth('kathir_customer_session') @ApiOperation({summary:'Change account password'})
  changePassword(@CurrentUser() user:AuthPrincipal,@Body() dto:ChangePasswordDto){return this.auth.changePassword(user.id,dto)}
}
@ApiTags('driver authentication')
@Controller({path:'driver/auth',version:'1'})
export class DriverAuthController {
  constructor(private readonly otp:OtpService,private readonly auth:AuthService,private readonly sessions:SessionService,private readonly prisma:PrismaService){}
  @Public() @Post('login') @Throttle({default:{limit:10,ttl:60_000}}) async login(@Body() dto:LoginDto,@Res({passthrough:true}) res:Response){const result=await this.auth.loginWithPassword(dto,[UserRole.DRIVER]);res.cookie(DRIVER_COOKIE,result.session.token,this.sessions.cookieOptions(result.session.expiresAt));return {authenticated:true,driver:{id:result.user.driver!.id,driverId:result.user.driver!.driverCode,name:result.user.displayName,phone:result.user.phone,verification:result.user.driver!.approval.toLowerCase()}}}
  @Public() @Post('otp') @Throttle({default:{limit:5,ttl:60_000}}) request(@Body() dto:RequestOtpDto){return this.otp.request(dto.phone,OtpPurpose.DRIVER_LOGIN)}
  @Public() @Post('otp/verify') @Throttle({default:{limit:8,ttl:60_000}}) async verify(@Body() dto:VerifyOtpDto,@Res({passthrough:true}) res:Response){const result=await this.auth.staffLogin(dto,UserRole.DRIVER,OtpPurpose.DRIVER_LOGIN);res.cookie(DRIVER_COOKIE,result.session.token,this.sessions.cookieOptions(result.session.expiresAt));return {authenticated:true,driver:{id:result.user.driver!.id,driverId:result.user.driver!.driverCode,name:result.user.displayName,phone:result.user.phone,verification:result.user.driver!.approval.toLowerCase()}}}
  @UseGuards(SessionGuard,RolesGuard) @RequireRoles(UserRole.DRIVER) @Post('logout') async logout(@CurrentUser() user:AuthPrincipal,@Res({passthrough:true}) res:Response){await this.auth.logout(user.sessionId);res.clearCookie(DRIVER_COOKIE,this.sessions.cookieOptions(new Date(0)));return {ok:true}}
}
@ApiTags('admin authentication')
@Controller({path:'admin/auth',version:'1'})
export class AdminAuthController {
  constructor(private readonly otp:OtpService,private readonly auth:AuthService,private readonly sessions:SessionService){}
  @Public() @Post('login') @Throttle({default:{limit:10,ttl:60_000}}) async login(@Body() dto:LoginDto,@Res({passthrough:true}) res:Response){const result=await this.auth.loginWithPassword(dto,[UserRole.ADMIN,UserRole.FINANCE,UserRole.DISPATCH,UserRole.SUPPORT]);res.cookie(ADMIN_COOKIE,result.session.token,this.sessions.cookieOptions(result.session.expiresAt));return {id:result.user.id,name:result.user.displayName,email:result.user.email,role:result.user.role,permissions:result.permissions}}
  @Public() @Post('otp') @Throttle({default:{limit:5,ttl:60_000}}) request(@Body() dto:RequestOtpDto){return this.otp.request(dto.phone,OtpPurpose.ADMIN_LOGIN)}
  @Public() @Post('otp/verify') @Throttle({default:{limit:8,ttl:60_000}}) async verify(@Body() dto:VerifyOtpDto,@Res({passthrough:true}) res:Response){const result=await this.auth.staffLogin(dto,UserRole.ADMIN,OtpPurpose.ADMIN_LOGIN);res.cookie(ADMIN_COOKIE,result.session.token,this.sessions.cookieOptions(result.session.expiresAt));return {id:result.user.id,name:result.user.displayName,email:result.user.email,role:result.user.role,permissions:result.permissions}}
  @UseGuards(SessionGuard,RolesGuard) @RequireRoles(UserRole.ADMIN,UserRole.FINANCE,UserRole.DISPATCH,UserRole.SUPPORT) @Post('logout') async logout(@CurrentUser() user:AuthPrincipal,@Res({passthrough:true}) res:Response){await this.auth.logout(user.sessionId);res.clearCookie(ADMIN_COOKIE,this.sessions.cookieOptions(new Date(0)));return {ok:true}}
}
@ApiTags('sessions')
@Controller({path:'driver',version:'1'})
@UseGuards(SessionGuard,RolesGuard)
@RequireRoles(UserRole.DRIVER)
export class DriverMeController {
  constructor(private readonly prisma:PrismaService){}
  @Get('me') @ApiCookieAuth('kathir_driver_session') async me(@CurrentUser() user:AuthPrincipal){const row=await this.prisma.driver.findUniqueOrThrow({where:{id:user.driverId},include:{user:true,vehicle:true}});return {id:row.id,name:row.user.displayName,phone:row.user.phone,driverId:row.driverCode,verification:row.approval.toLowerCase(),licenceStatus:row.licenseVerifiedAt?'approved':'pending',vehicle:row.vehicle?{category:row.vehicle.category,registration:row.vehicle.registration}:null}}
}
@ApiTags('admin session')
@Controller({path:'admin',version:'1'})
@UseGuards(SessionGuard,RolesGuard)
@RequireRoles(UserRole.ADMIN,UserRole.FINANCE,UserRole.DISPATCH,UserRole.SUPPORT)
export class AdminMeController {
 constructor(private readonly prisma:PrismaService){}
 @Get('me') @ApiCookieAuth('kathir_admin_session') async me(@CurrentUser() user:AuthPrincipal){const row=await this.prisma.user.findUniqueOrThrow({where:{id:user.id},include:{roleBindings:{include:{role:{include:{permissions:{include:{permission:true}}}}}}}});return {id:row.id,name:row.displayName,email:row.email,role:row.role,permissions:row.roleBindings.flatMap(b=>b.role.permissions.map(p=>p.permission.key))}}
}
