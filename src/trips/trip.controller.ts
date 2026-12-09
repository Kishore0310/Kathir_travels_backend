import { Body, Controller, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser, RequireRoles } from '../security/security.decorators';
import { SessionGuard } from '../security/session.guard';
import { RolesGuard } from '../security/roles.guard';
import type { AuthPrincipal } from '../security/security.types';
import { TripService } from './trip.service';
import { TripProblemDto, TripStatusDto } from '../drivers/dto/driver-actions.dto';
@ApiTags('driver trips')
@Controller({path:'driver/trips',version:'1'})
@UseGuards(SessionGuard,RolesGuard) @RequireRoles(UserRole.DRIVER) @ApiCookieAuth('kathir_driver_session')
export class TripController {constructor(private readonly trips:TripService){} @Patch(':id/status') @ApiOperation({summary:'Accept/reject or transition a trip owned by the authenticated driver'}) update(@Param('id') id:string,@Body() dto:TripStatusDto,@CurrentUser() user:AuthPrincipal){return this.trips.updateAsDriver(id,dto.status,user)} @Post(':id/problems') report(@Param('id') id:string,@Body() dto:TripProblemDto,@CurrentUser() user:AuthPrincipal){return this.trips.reportProblem(id,dto.message,user)}}
