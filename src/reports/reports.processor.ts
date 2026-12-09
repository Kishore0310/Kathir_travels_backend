import { Processor,WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { ReportsService } from './reports.service';
@Processor('reports') export class ReportsProcessor extends WorkerHost {constructor(private readonly reports:ReportsService){super()} async process(job:Job<{type:string;from?:string;to?:string}>){if(job.name==='generate-report')return this.reports.summary(job.data.from,job.data.to);}}
