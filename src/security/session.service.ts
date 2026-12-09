import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'node:crypto';
import type { User } from '@prisma/client';
import { PrismaService } from '../database/prisma.module';
import type { AuthPrincipal } from './security.types';

export const ADMIN_COOKIE='kathir_admin_session';
export const DRIVER_COOKIE='kathir_driver_session';
export const CUSTOMER_COOKIE='kathir_customer_session';
export function parseCookies(header?:string):Record<string,string>{return Object.fromEntries((header??'').split(';').map(x=>x.trim()).filter(Boolean).map(piece=>{const i=piece.indexOf('=');if(i<0)return ['',''];return [decodeURIComponent(piece.slice(0,i)),decodeURIComponent(piece.slice(i+1))]}).filter(([k])=>Boolean(k)))}
export function digest(value:string){return createHash('sha256').update(value).digest('hex')}
@Injectable()
export class SessionService {
  constructor(private readonly prisma:PrismaService,private readonly config:ConfigService){}
  async create(user:User){const token=randomBytes(32).toString('base64url');const hours=Number(this.config.get('SESSION_TTL_HOURS',168));const expiresAt=new Date(Date.now()+hours*3_600_000);const session=await this.prisma.session.create({data:{tokenHash:digest(token),userId:user.id,expiresAt}});return {token,expiresAt,sessionId:session.id}}
  async validate(token:string):Promise<AuthPrincipal>{const session=await this.prisma.session.findUnique({where:{tokenHash:digest(token)},include:{user:{include:{driver:true,roleBindings:{include:{role:{include:{permissions:{include:{permission:true}}}}}}}}}});if(!session||session.revokedAt||session.expiresAt<=new Date()||!session.user.isActive)throw new UnauthorizedException('Session is invalid or expired.');if(session.user.role==='DRIVER'&&session.user.driver?.approval!=='APPROVED')throw new UnauthorizedException('Driver account is not approved.');const permissions=session.user.roleBindings.flatMap(x=>x.role.permissions.map(p=>p.permission.key));return {id:session.user.id,phone:session.user.phone,role:session.user.role,driverId:session.user.driver?.id,permissions,sessionId:session.id}}
  async revoke(sessionId:string){await this.prisma.session.updateMany({where:{id:sessionId,revokedAt:null},data:{revokedAt:new Date()}})}
  cookieOptions(expires:Date){return {httpOnly:true,secure:this.config.get('NODE_ENV')==='production',sameSite:'lax' as const,expires,path:'/',domain:this.config.get<string>('SESSION_COOKIE_DOMAIN')||undefined}}
}
