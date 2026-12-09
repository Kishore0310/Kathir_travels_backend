import { Controller,Get,Param,Post,Query,UseGuards } from '@nestjs/common';
import { IsOptional,IsString } from 'class-validator';
import { SessionGuard } from '../security/session.guard';
import { RolesGuard } from '../security/roles.guard';
import { CurrentUser,RequirePermissions,RequireRoles } from '../security/security.decorators';
import type { AuthPrincipal } from '../security/security.types';
import { ReportsService } from './reports.service';
@Controller('admin/reports') @UseGuards(SessionGuard,RolesGuard) @RequireRoles('ADMIN','FINANCE') export class ReportsController {constructor(private readonly reports:ReportsService){} @Get('summary') @RequirePermissions('reports.read') summary(@Query('from') from?:string,@Query('to') to?:string){return this.reports.summary(from,to)} @Post() @RequirePermissions('reports.create') create(@Query('type') type='summary',@Query('from') from?:string,@Query('to') to?:string,@CurrentUser() actor?:AuthPrincipal){return this.reports.enqueue(type,from,to,actor!)} @Get('jobs/:id') @RequirePermissions('reports.read') job(@Param('id') id:string){return this.reports.getJob(id)} }
