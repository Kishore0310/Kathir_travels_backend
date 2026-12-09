import { IsNumber, IsOptional, IsString, IsUUID, Max, Min, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
export class CreateOrderDto { @ApiProperty() @IsString() @MinLength(8) bookingReference!:string; @ApiProperty() @IsString() mobile!:string; @ApiProperty() @IsString() @MinLength(20) verificationToken!:string }
export class VerifyPaymentDto { @ApiProperty() @IsUUID() paymentRecordId!:string; @ApiProperty() @IsString() razorpayOrderId!:string; @ApiProperty() @IsString() razorpayPaymentId!:string; @ApiProperty() @IsString() razorpaySignature!:string; @ApiProperty() @IsString() mobile!:string; @ApiProperty() @IsString() @MinLength(20) verificationToken!:string }
export class RefundDto { @ApiProperty() @IsUUID() paymentId!:string; @ApiProperty() @IsNumber() @Min(1) amount!:number; @ApiProperty() @IsString() @MinLength(4) reason!:string; @ApiProperty() @IsString() @MinLength(8) idempotencyKey!:string }
