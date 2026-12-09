import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthPrincipal } from './security.types';
export const IS_PUBLIC='isPublic';
export const REQUIRED_PERMISSIONS='requiredPermissions';
export const REQUIRED_ROLES='requiredRoles';
export const Public=()=>SetMetadata(IS_PUBLIC,true);
export const RequirePermissions=(...permissions:string[])=>SetMetadata(REQUIRED_PERMISSIONS,permissions);
export const RequireRoles=(...roles:string[])=>SetMetadata(REQUIRED_ROLES,roles);
export const CurrentUser=createParamDecorator((_data:unknown,ctx:ExecutionContext):AuthPrincipal=>ctx.switchToHttp().getRequest().user);
