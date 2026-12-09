import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { NotificationChannel, NotificationStatus } from '@prisma/client';
import type { Queue } from 'bullmq';
import { PrismaService } from '../database/prisma.module';
import { tryEnqueue } from '../common/safe-queue';
@Injectable()
export class NotificationsService {private readonly logger=new Logger(NotificationsService.name);constructor(private readonly prisma:PrismaService,@InjectQueue('notifications') private readonly queue:Queue){}async send(input:{channel:NotificationChannel;recipient:string;template:string;payload:Record<string,unknown>;userId?:string;bookingId?:string}){const row=await this.prisma.notification.create({data:{...input,status:NotificationStatus.QUEUED,payload:input.payload as never}});await tryEnqueue(this.queue,'send-notification',{notificationId:row.id},{attempts:5,backoff:{type:'exponential',delay:2000},removeOnComplete:2000,removeOnFail:5000},this.logger);return row}}
