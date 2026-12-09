import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { REQUIRED_PERMISSIONS, REQUIRED_ROLES } from './security.decorators';
@Injectable()
export class RolesGuard implements CanActivate {constructor(private readonly reflector:Reflector){}canActivate(context:ExecutionContext){const roles=this.reflector.getAllAndOverride<string[]>(REQUIRED_ROLES,[context.getHandler(),context.getClass()])??[];const required=this.reflector.getAllAndOverride<string[]>(REQUIRED_PERMISSIONS,[context.getHandler(),context.getClass()])??[];if(!roles.length&&!required.length)return true;const user=context.switchToHttp().getRequest().user;if(roles.length&&!roles.includes(user?.role))throw new ForbiddenException('This account role cannot access the resource.');if(required.length&&!required.every(p=>user?.permissions?.includes(p)))throw new ForbiddenException('Missing required permission.');return true}}
