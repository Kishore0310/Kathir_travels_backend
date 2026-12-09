import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC } from './security.decorators';
import { ADMIN_COOKIE, CUSTOMER_COOKIE, DRIVER_COOKIE, parseCookies, SessionService } from './session.service';
@Injectable()
export class SessionGuard implements CanActivate {
 constructor(private readonly reflector:Reflector,private readonly sessions:SessionService){}
 async canActivate(context:ExecutionContext){if(this.reflector.getAllAndOverride<boolean>(IS_PUBLIC,[context.getHandler(),context.getClass()]))return true;const req=context.switchToHttp().getRequest();const cookies=parseCookies(req.headers.cookie);const bearer=req.headers.authorization?.startsWith('Bearer ')?req.headers.authorization.slice(7):undefined;const path=String(req.url??'');const cookieToken=path.includes('/admin')?cookies[ADMIN_COOKIE]:path.includes('/driver')?cookies[DRIVER_COOKIE]:cookies[CUSTOMER_COOKIE];const token=bearer??cookieToken;if(!token)throw new UnauthorizedException('Authentication is required.');req.user=await this.sessions.validate(token);return true}
}
