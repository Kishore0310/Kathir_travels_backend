import { Injectable, NotFoundException } from '@nestjs/common';
import { SupportStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.module';
import { AuditService } from '../security/audit.service';
import type { AuthPrincipal } from '../security/security.types';
@Injectable()
export class SupportService {
 constructor(private readonly db:PrismaService,private readonly audit:AuditService){}
 create(dto:{contactName:string;phone:string;subject:string;message:string;bookingReference?:string}) { return this.db.supportTicket.create({data:{contactName:dto.contactName.trim(),phone:dto.phone.trim(),subject:dto.subject.trim(),message:dto.message.trim(),...(dto.bookingReference?{booking:{connect:{reference:dto.bookingReference.toUpperCase()}}}:{})}}); }
 async list(status?:SupportStatus,page=1,limit=25){const take=Math.min(100,Math.max(1,limit)),where=status?{status}:{};const [items,total]=await Promise.all([this.db.supportTicket.findMany({where,include:{booking:{select:{reference:true,status:true}},},orderBy:{createdAt:'desc'},skip:(Math.max(1,page)-1)*take,take}),this.db.supportTicket.count({where})]);return{items,total,page,limit:take};}
 async update(id:string,status:SupportStatus,actor:AuthPrincipal){const row=await this.db.supportTicket.update({where:{id},data:{status}}).catch(()=>{throw new NotFoundException('Support ticket not found.');});await this.audit.record({actorId:actor.id,action:'support.ticket.updated',entityType:'supportTicket',entityId:id,metadata:{status}});return row;}
}
