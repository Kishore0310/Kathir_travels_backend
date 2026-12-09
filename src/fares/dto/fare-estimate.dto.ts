import { IsEnum, IsInt, IsNumber, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { BookingType, VehicleCategory } from '@prisma/client';
export class FareEstimateDto {
  @ApiProperty({example:'sedan'}) @IsOptional() @IsString() vehicleId?:string;
  @ApiProperty({enum:VehicleCategory,required:false}) @IsOptional() @IsEnum(VehicleCategory) category?:VehicleCategory;
  @ApiProperty({example:'One way'}) @IsOptional() @IsString() type?:string;
  @ApiProperty({example:'Coimbatore Airport'}) @IsString() @MinLength(2) pickup!:string;
  @ApiProperty({example:'Brookefields Mall'}) @IsString() @MinLength(2) drop!:string;
  @ApiProperty({required:false}) @IsOptional() @IsInt() @Min(1) @Max(24) hours?:number;
  @ApiProperty({required:false}) @IsOptional() @IsInt() @Min(1) @Max(8) passengerCount?:number;
  @ApiProperty({required:false,example:'aliyar'}) @IsOptional() @IsString() standardTripSlug?:string;
}
export function normalizeBookingType(raw?:string):BookingType{const value=(raw??'').toLowerCase().replace(/[ _-]/g,'');const map:Record<string,BookingType>={local:BookingType.LOCAL,'oneway':BookingType.OUTSTATION_ONE_WAY,outstation:BookingType.OUTSTATION_ONE_WAY,outstationoneway:BookingType.OUTSTATION_ONE_WAY,'roundtrip':BookingType.OUTSTATION_ROUND_TRIP,outstationroundtrip:BookingType.OUTSTATION_ROUND_TRIP,airport:BookingType.AIRPORT,hourly:BookingType.HOURLY};const result=map[value];if(!result)throw new Error('Unsupported trip type.');return result}
