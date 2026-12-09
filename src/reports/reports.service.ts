import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { PrismaService } from '../database/prisma.module';
import { AuditService } from '../security/audit.service';
import type { AuthPrincipal } from '../security/security.types';
import { tryEnqueue } from '../common/safe-queue';
@Injectable()
export class ReportsService {
 private readonly logger=new Logger(ReportsService.name);
 constructor(private readonly db:PrismaService,@InjectQueue('reports') private readonly queue:Queue,private readonly audit:AuditService){}
 async summary(from?:string,to?:string){const start=from?new Date(from):new Date(new Date().getFullYear(),new Date().getMonth(),1),end=to?new Date(to):new Date();const where={createdAt:{gte:start,lte:end}};const [bookings,payments,earnings]=await Promise.all([this.db.booking.groupBy({by:['status'],where, _count:{_all:true}}),this.db.payment.aggregate({where:{createdAt:where.createdAt,status:'CAPTURED'},_sum:{amount:true},_count:{_all:true}}),this.db.driverEarning.aggregate({where:{createdAt:where.createdAt},_sum:{grossAmount:true,commissionAmount:true,netAmount:true}})]);return{period:{from:start,to:end},bookings,payments:{capturedCount:payments._count._all,revenue:payments._sum.amount??0},driverEarnings:earnings._sum};}
 async enqueue(type:string,from:string|undefined,to:string|undefined,actor:AuthPrincipal){const queued=await tryEnqueue(this.queue,'generate-report',{type,from,to,requestedBy:actor.id},{attempts:3,removeOnComplete:100,removeOnFail:500},this.logger);await this.audit.record({actorId:actor.id,action:queued?'report.queued':'report.generated.inline',entityType:'report',metadata:{type,from,to}});if(!queued){const data=await this.summary(from,to);return{status:'completed',data};}return{status:'queued'};}
 async getJob(id:string){const job=await this.queue.getJob(id);if(!job)throw new NotFoundException('Report job not found.');return{jobId:job.id,state:await job.getState(),progress:job.progress,result:job.returnvalue,failedReason:job.failedReason};}
}
