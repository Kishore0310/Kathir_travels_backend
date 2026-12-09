import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { DispatchService } from './dispatch.service';
import { DispatchProcessor } from './dispatch.processor';
@Module({imports:[BullModule.registerQueue({name:'dispatch'})],providers:[DispatchService,DispatchProcessor],exports:[DispatchService]})export class DispatchModule{}
