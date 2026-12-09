import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { FareController } from './fare.controller';
import { FareService } from './fare.service';
import { RouteEstimatorService } from './route-estimator.service';
@Module({imports:[HttpModule],controllers:[FareController],providers:[FareService,RouteEstimatorService],exports:[FareService]}) export class FareModule{}
