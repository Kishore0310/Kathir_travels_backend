import { IsEmail, IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OtpPurpose } from '@prisma/client';
export class RequestOtpDto {
  @ApiProperty({ example: '+919876543210' }) @Matches(/^(?:\+91)?[6-9]\d{9}$/) phone!:string;
  @ApiPropertyOptional({ enum: OtpPurpose, default: OtpPurpose.CUSTOMER_BOOKING }) @IsOptional() @IsEnum(OtpPurpose) purpose:OtpPurpose=OtpPurpose.CUSTOMER_BOOKING;
}
export class VerifyOtpDto {
  @ApiProperty({ format:'uuid' }) @Matches(/^[0-9a-f-]{36}$/i) challengeId!:string;
  @ApiProperty({ example:'123456' }) @Matches(/^\d{6}$/) code!:string;
}
export class RegisterDto {
  @ApiProperty({ example: 'Meera Krishnan' }) @IsString() @MinLength(2) @MaxLength(120) name!:string;
  @ApiProperty({ example: '9876543211' }) @Matches(/^(?:\+91)?[6-9]\d{9}$/) phone!:string;
  @ApiPropertyOptional({ example: 'meera@example.com' }) @IsOptional() @IsEmail() @MaxLength(255) email?:string;
  @ApiProperty({ example: 'Customer@123' }) @IsString() @MinLength(6) @MaxLength(128) password!:string;
}
export class LoginDto {
  @ApiProperty({ example: '9876543211' }) @IsString() @MinLength(4) @MaxLength(255) identifier!:string;
  @ApiProperty({ example: 'Customer@123' }) @IsString() @MinLength(1) @MaxLength(128) password!:string;
}
export class UpdateProfileDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(120) displayName?:string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(255) email?:string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) city?:string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) savedPickupAddress?:string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) emergencyContact?:string;
}
export class ChangePasswordDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(128) currentPassword?:string;
  @ApiProperty() @IsString() @MinLength(6) @MaxLength(128) newPassword!:string;
}
