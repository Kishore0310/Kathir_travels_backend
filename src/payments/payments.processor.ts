import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { PaymentsService } from './payments.service';
@Processor('payments')
export class PaymentsProcessor extends WorkerHost {
  constructor(private readonly service: PaymentsService) { super(); }
  async process(job: Job<{ paymentId: string }>) { if (job.name === 'reconcile') return this.service.reconcile(job.data.paymentId); }
}
