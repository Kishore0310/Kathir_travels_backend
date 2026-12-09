import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { SessionService } from './session.service';
import { SessionGuard } from './session.guard';
import { RolesGuard } from './roles.guard';
import { CsrfGuard } from './csrf.guard';
import { AuditService } from './audit.service';
@Global()
@Module({providers:[SessionService,AuditService,SessionGuard,RolesGuard,CsrfGuard,{provide:APP_GUARD,useClass:CsrfGuard}],exports:[SessionService,AuditService,SessionGuard,RolesGuard]})
export class SecurityModule{}
