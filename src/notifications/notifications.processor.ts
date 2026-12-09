import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { NotificationStatus } from '@prisma/client';
import type { Job } from 'bullmq';
import { PrismaService } from '../database/prisma.module';
@Processor('notifications')
export class NotificationsProcessor extends WorkerHost {private readonly logger=new Logger(NotificationsProcessor.name);constructor(private readonly prisma:PrismaService,private readonly config:ConfigService){super()}async process(job:Job<{notificationId:string}>){if(job.name!=='send-notification')return;if(!this.config.get('SMS_API_URL')||!this.config.get('SMS_API_TOKEN')){if(this.config.get('NODE_ENV')==='production')throw new Error('SMS delivery provider is not configured.');this.logger.debug(`Development notification ${job.data.notificationId} queued (no provider configured).`);return}const notice=await this.prisma.notification.findUnique({where:{id:job.data.notificationId}});if(!notice||notice.status===NotificationStatus.SENT)return;const res=await fetch(this.config.getOrThrow('SMS_API_URL'),{method:'POST',headers:{Authorization:`Bearer ${this.config.getOrThrow('SMS_API_TOKEN')}`,'Content-Type':'application/json'},body:JSON.stringify({to:notice.recipient,senderId:this.config.get('SMS_SENDER_ID'),template:notice.template,variables:notice.payload})});if(!res.ok)throw new Error(`SMS provider returned ${res.status}`);await this.prisma.notification.update({where:{id:notice.id},data:{status:NotificationStatus.SENT,sentAt:new Date()}})}}
