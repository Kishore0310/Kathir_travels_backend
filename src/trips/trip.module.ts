import { Module } from '@nestjs/common';
import { TripController } from './trip.controller';
import { TripService } from './trip.service';
import { DispatchModule } from '../dispatch/dispatch.module';
@Module({imports:[DispatchModule],controllers:[TripController],providers:[TripService],exports:[TripService]})export class TripModule{}
