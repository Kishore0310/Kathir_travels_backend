import { IsDateString, IsEnum, IsInt, IsOptional, IsString, Matches, Max, Min, MinLength, IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { BookingType, VehicleCategory } from '@prisma/client';
export class CreateBookingDto {
 @ApiProperty() @IsString() @MinLength(2) customerName!:string;
 @ApiProperty({example:'+919876543210'}) @Matches(/^(?:\+91)?[6-9]\d{9}$/) mobile!:string;
 @ApiProperty() @IsString() @MinLength(2) pickup!:string;
 @ApiProperty() @IsString() @MinLength(2) drop!:string;
 @ApiProperty({format:'date-time'}) @IsDateString() pickupAt!:string;
 @ApiProperty({required:false,format:'date-time'}) @IsOptional() @IsDateString() returnAt?:string;
 @ApiProperty({enum:BookingType}) @IsEnum(BookingType) type!:BookingType;
 @ApiProperty({enum:VehicleCategory}) @IsEnum(VehicleCategory) category!:VehicleCategory;
 @ApiProperty({minimum:1,maximum:8}) @IsInt() @Min(1) @Max(8) passengerCount!:number;
 @ApiProperty() @IsString() @MinLength(1) luggageRequirement!:string;
 @ApiProperty({format:'uuid'}) @IsUUID() quoteId!:string;
 @ApiProperty({required:false}) @IsOptional() @IsString() @MinLength(20) verificationToken?:string;
}
