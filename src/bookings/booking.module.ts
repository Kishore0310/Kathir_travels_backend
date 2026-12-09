import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { BookingController } from './booking.controller';
import { BookingService } from './booking.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuthModule } from '../auth/auth.module';
import { FareModule } from '../fares/fare.module';
import { DispatchModule } from '../dispatch/dispatch.module';
@Module({imports:[BullModule.registerQueue({name:'dispatch'}),NotificationsModule,AuthModule,FareModule,DispatchModule],controllers:[BookingController],providers:[BookingService],exports:[BookingService]}) export class BookingModule{}
