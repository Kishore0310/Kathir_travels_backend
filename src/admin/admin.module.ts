import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { SecurityModule } from '../security/security.module';
import { DispatchModule } from '../dispatch/dispatch.module';
@Module({ imports: [SecurityModule,DispatchModule], controllers: [AdminController], providers: [AdminService] }) export class AdminModule {}
