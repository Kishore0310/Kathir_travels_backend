import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';

@Processor('otp')
export class OtpDeliveryProcessor extends WorkerHost {
  private readonly logger=new Logger(OtpDeliveryProcessor.name);
  constructor(private readonly config:ConfigService){super()}
  async process(job:Job<{phone:string;code:string;purpose:string}>) {
    if(job.name!=='send-otp')return;
    const url=this.config.get<string>('SMS_API_URL');const token=this.config.get<string>('SMS_API_TOKEN');
    if(!url||!token){if(this.config.get('NODE_ENV')==='production')throw new Error('SMS provider is not configured.');this.logger.debug(`Development OTP for ${job.data.phone.slice(-4)} (${job.data.purpose}): ${job.data.code}`);return {delivered:false,development:true}}
    const response=await fetch(url,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({to:job.data.phone,senderId:this.config.get('SMS_SENDER_ID'),template:'otp',variables:{code:job.data.code}})});
    if(!response.ok)throw new Error(`SMS provider returned ${response.status}`);
    return {delivered:true};
  }
}
