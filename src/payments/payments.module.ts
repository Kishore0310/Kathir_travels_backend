import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';
import { PaymentsProcessor } from './payments.processor';
import { SecurityModule } from '../security/security.module';
import { AuthModule } from '../auth/auth.module';
@Module({ imports: [BullModule.registerQueue({ name: 'payments' }), SecurityModule, AuthModule], controllers: [PaymentsController], providers: [PaymentsService, PaymentsProcessor], exports: [PaymentsService] })
export class PaymentsModule {}
