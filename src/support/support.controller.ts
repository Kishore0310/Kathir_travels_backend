import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { SupportStatus } from '@prisma/client';
import { SessionGuard } from '../security/session.guard';
import { RolesGuard } from '../security/roles.guard';
import { CurrentUser, Public, RequirePermissions, RequireRoles } from '../security/security.decorators';
import type { AuthPrincipal } from '../security/security.types';
import { SupportService } from './support.service';
class TicketDto { @IsString() @MaxLength(120) contactName!:string; @IsString() @MaxLength(20) phone!:string; @IsString() @MaxLength(160) subject!:string; @IsString() @MinLength(10) @MaxLength(4000) message!:string; @IsOptional() @IsString() bookingReference?:string }
class StatusDto { @IsEnum(SupportStatus) status!:SupportStatus }
@Controller('support') export class SupportController {
 constructor(private readonly service:SupportService){}
 @Post('tickets') @Public() create(@Body() dto:TicketDto){return this.service.create(dto)}
 @Get('admin/tickets') @UseGuards(SessionGuard,RolesGuard) @RequireRoles('ADMIN','SUPPORT') @RequirePermissions('support.read') list(@Query('status') status?:SupportStatus,@Query('page') page?:string,@Query('limit') limit?:string){return this.service.list(status,Number(page)||1,Number(limit)||25)}
 @Patch('admin/tickets/:id') @UseGuards(SessionGuard,RolesGuard) @RequireRoles('ADMIN','SUPPORT') @RequirePermissions('support.write') update(@Param('id') id:string,@Body() dto:StatusDto,@CurrentUser() actor:AuthPrincipal){return this.service.update(id,dto.status,actor)}
}
