import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { DispatchService } from './dispatch.service';
@Processor('dispatch')
export class DispatchProcessor extends WorkerHost {constructor(private readonly dispatch:DispatchService){super()}async process(job:Job<{bookingId?:string;assignmentId?:string}>){if(job.name==='assign-booking'&&job.data.bookingId)return this.dispatch.assignNext(job.data.bookingId);if(job.name==='assignment-timeout'&&job.data.assignmentId)return this.dispatch.timeout(job.data.assignmentId);return {skipped:true}}}
