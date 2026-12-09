import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { IsArray, IsOptional, IsString, MaxLength } from 'class-validator';
import { SessionGuard } from '../security/session.guard';
import { RolesGuard } from '../security/roles.guard';
import { RequirePermissions, CurrentUser, RequireRoles } from '../security/security.decorators';
import type { AuthPrincipal } from '../security/security.types';
import { RbacService } from './rbac.service';
class RoleDto { @IsString() @MaxLength(80) name!: string; @IsOptional() @IsString() description?: string }
class PermissionsDto { @IsArray() @IsString({ each: true }) permissions!: string[] }
class BindDto { @IsString() userId!: string; @IsString() roleId!: string }
@Controller('admin/rbac') @UseGuards(SessionGuard, RolesGuard) @RequireRoles('ADMIN') @RequirePermissions('rbac.read')
export class RbacController {
 constructor(private readonly service: RbacService) {}
 @Get('roles') list() { return this.service.list(); }
 @Post('roles') @RequirePermissions('rbac.write') create(@Body() dto: RoleDto) { return this.service.create(dto.name, dto.description); }
 @Post('roles/:id/permissions') @RequirePermissions('rbac.write') permissions(@Param('id') id: string, @Body() dto: PermissionsDto, @CurrentUser() actor: AuthPrincipal) { return this.service.setPermissions(id, dto.permissions, actor); }
 @Post('bindings') @RequirePermissions('rbac.write') bind(@Body() dto: BindDto, @CurrentUser() actor: AuthPrincipal) { return this.service.bind(dto.userId, dto.roleId, actor); }
}
