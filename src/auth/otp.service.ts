import { HttpException, HttpStatus, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { OtpPurpose, UserRole } from '@prisma/client';
import type { Queue } from 'bullmq';
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../database/prisma.module';
import type { Prisma } from '@prisma/client';
import { digest } from '../security/session.service';
import { tryEnqueue } from '../common/safe-queue';

@Injectable()
export class OtpService {
  private readonly logger=new Logger(OtpService.name);
  constructor(private readonly prisma:PrismaService,private readonly config:ConfigService,@InjectQueue('otp') private readonly queue:Queue){}
  normalizePhone(raw:string){const digits=raw.replace(/\D/g,'');return digits.length===10?`+91${digits}`:`+${digits}`}
  private codeHash(challengeId:string,code:string){const pepper=this.config.getOrThrow<string>('OTP_PEPPER');return createHmac('sha256',pepper).update(`${challengeId}:${code}`).digest('hex')}
  async request(phoneRaw:string,purpose:OtpPurpose){const phone=this.normalizePhone(phoneRaw);const since=new Date(Date.now()-15*60_000);const recent=await this.prisma.otpChallenge.count({where:{phone,purpose,createdAt:{gte:since}}});if(recent>=5)throw new HttpException('Too many OTP requests. Please wait before trying again.',HttpStatus.TOO_MANY_REQUESTS);
    if(purpose===OtpPurpose.DRIVER_LOGIN){const driver=await this.prisma.driver.findFirst({where:{user:{phone,isActive:true}},include:{user:true}});if(!driver||driver.approval!== 'APPROVED')throw new UnauthorizedException('No approved driver is registered for this number.')}
    if(purpose===OtpPurpose.ADMIN_LOGIN){const user=await this.prisma.user.findFirst({where:{phone,isActive:true,role:{in:[UserRole.ADMIN,UserRole.SUPPORT,UserRole.FINANCE,UserRole.DISPATCH]}}});if(!user)throw new UnauthorizedException('No active administrator is registered for this number.')}
    const id=randomBytes(16).toString('hex').replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,'$1-$2-$3-$4-$5');const code=String(randomInt(100000,1_000_000));const ttl=Number(this.config.get('OTP_TTL_SECONDS',300));await this.prisma.otpChallenge.create({data:{id,phone,purpose,codeHash:this.codeHash(id,code),expiresAt:new Date(Date.now()+ttl*1000)}});const queued=await tryEnqueue(this.queue,'send-otp',{phone,code,purpose},{attempts:3,backoff:{type:'exponential',delay:1000},removeOnComplete:1000,removeOnFail:5000},this.logger);const isDev=this.config.get<string>('NODE_ENV')!=='production';const hasSms=Boolean(this.config.get<string>('SMS_API_URL')&&this.config.get<string>('SMS_API_TOKEN'));if(isDev&&(!queued||!hasSms))this.logger.log(`Development OTP for ${phone} (${purpose}): ${code}`);return {challengeId:id,destination:`••••••${phone.slice(-4)}`,...(isDev&&!hasSms?{devCode:code}:{})}
  }
  async verify(challengeId:string,code:string){const challenge=await this.prisma.otpChallenge.findUnique({where:{id:challengeId}});if(!challenge||challenge.expiresAt<=new Date()||challenge.verifiedAt||challenge.consumedAt)throw new UnauthorizedException('OTP challenge is invalid or expired.');const max=Number(this.config.get('OTP_MAX_ATTEMPTS',5));if(challenge.attempts>=max)throw new HttpException('OTP attempt limit reached.',HttpStatus.TOO_MANY_REQUESTS);const expected=Buffer.from(this.codeHash(challengeId,code),'hex');const stored=Buffer.from(challenge.codeHash,'hex');if(expected.length!==stored.length||!timingSafeEqual(expected,stored)){await this.prisma.otpChallenge.updateMany({where:{id:challengeId,attempts:{lt:max},verifiedAt:null},data:{attempts:{increment:1}}});throw new UnauthorizedException('Invalid one-time code.')}
    const grantToken=challenge.purpose===OtpPurpose.CUSTOMER_BOOKING||challenge.purpose===OtpPurpose.CUSTOMER_LOOKUP?randomBytes(32).toString('base64url'):undefined;const grantTtl=Number(this.config.get('PRICE_QUOTE_TTL_SECONDS',900));await this.prisma.$transaction(async tx=>{const changed=await tx.otpChallenge.updateMany({where:{id:challengeId,verifiedAt:null,consumedAt:null,expiresAt:{gt:new Date()},attempts:{lt:max}},data:{verifiedAt:new Date()}});if(changed.count!==1)throw new UnauthorizedException('OTP challenge has already been used.');if(grantToken)await tx.verificationGrant.create({data:{tokenHash:digest(grantToken),phone:challenge.phone,purpose:challenge.purpose,expiresAt:new Date(Date.now()+grantTtl*1000)}})});return {verified:true,verificationToken:grantToken,phone:challenge.phone,purpose:challenge.purpose}
  }
  async consumeGrantTx(tx:Prisma.TransactionClient,token:string,phone:string,purposes:OtpPurpose[]){const grant=await tx.verificationGrant.findUnique({where:{tokenHash:digest(token)}});if(!grant||grant.phone!==this.normalizePhone(phone)||!purposes.includes(grant.purpose)||grant.expiresAt<=new Date()||grant.consumedAt)throw new UnauthorizedException('Phone verification is required.');if(grant.purpose===OtpPurpose.CUSTOMER_BOOKING){const consumed=await tx.verificationGrant.updateMany({where:{id:grant.id,consumedAt:null,expiresAt:{gt:new Date()}},data:{consumedAt:new Date()}});if(consumed.count!==1)throw new UnauthorizedException('Verification grant has already been used.');}return grant}
  async consumeGrant(token:string,phone:string,purposes:OtpPurpose[]){return this.prisma.$transaction(tx=>this.consumeGrantTx(tx,token,phone,purposes))}
}
