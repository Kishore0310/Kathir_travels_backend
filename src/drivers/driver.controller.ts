import { Body, Controller, Get, NotFoundException, Param, Patch, Post, Sse, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { CurrentUser, RequireRoles } from '../security/security.decorators';
import { SessionGuard } from '../security/session.guard';
import { RolesGuard } from '../security/roles.guard';
import type { AuthPrincipal } from '../security/security.types';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { DriverService } from './driver.service';
import { AvailabilityDto, LocationDto } from './dto/driver-actions.dto';
@ApiTags('driver portal')
@Controller({path:'driver',version:'1'})
@UseGuards(SessionGuard,RolesGuard) @RequireRoles(UserRole.DRIVER) @ApiCookieAuth('kathir_driver_session')
export class DriverController {
 constructor(private readonly drivers:DriverService,private readonly realtime:RealtimeGateway){}
 @Get('dashboard') @ApiOperation({summary:'Get only the authenticated driver’s profile, trips and earnings'}) dashboard(@CurrentUser() user:AuthPrincipal){return this.drivers.dashboard(user)}
 @Sse('events') @SkipThrottle() @ApiOperation({summary:'Stream real-time assigned trips and updates for the authenticated driver'}) events(@CurrentUser() user:AuthPrincipal){if(!user.driverId)throw new NotFoundException('Driver profile not found.');return this.realtime.streamDriver(user.driverId)}
 @Patch('notifications/read') @ApiOperation({summary:'Mark driver in-app notifications as read'}) readNotifications(@CurrentUser() user:AuthPrincipal){return this.drivers.markNotificationsRead(user)}
 @Patch('me/availability') @ApiOperation({summary:'Set current driver online/offline'}) availability(@CurrentUser() user:AuthPrincipal,@Body() dto:AvailabilityDto){return this.drivers.setAvailability(user,dto.online)}
 @Post('location') @ApiOperation({summary:'Submit authenticated driver GPS during an active trip'}) location(@CurrentUser() user:AuthPrincipal,@Body() dto:LocationDto){return this.drivers.updateLocation(user,dto)}
 @Get('location/status') @ApiOperation({summary:'Get the timestamp and accuracy of the last successful GPS update'}) locationStatus(@CurrentUser() user:AuthPrincipal){return this.drivers.locationStatus(user)}
 @Get('trips/:id') @ApiOperation({summary:'Get a trip assigned to the authenticated driver'}) trip(@CurrentUser() user:AuthPrincipal,@Param('id') id:string){return this.drivers.tripDetails(user,id)}
}
