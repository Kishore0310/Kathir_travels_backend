import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.module';
@Injectable()
export class AuditService {private readonly logger=new Logger(AuditService.name);constructor(private readonly prisma:PrismaService){}async record(event:{actorId?:string;action:string;entityType:string;entityId?:string;ipAddress?:string;metadata?:Record<string,unknown>}){try{return await this.prisma.auditLog.create({data:{...event,metadata:event.metadata as never}})}catch(error){this.logger.error(`Audit write failed for ${event.action}`,error instanceof Error?error.stack:undefined);throw error}}}
