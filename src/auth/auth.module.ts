import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { GuestAuthController, DriverAuthController, AdminAuthController, DriverMeController, AdminMeController, ProfileController } from './auth.controller';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { OtpDeliveryProcessor } from './otp-delivery.processor';
@Module({imports:[BullModule.registerQueue({name:'otp'})],controllers:[GuestAuthController,DriverAuthController,AdminAuthController,DriverMeController,AdminMeController,ProfileController],providers:[AuthService,OtpService,OtpDeliveryProcessor],exports:[OtpService,AuthService]})
export class AuthModule{}
