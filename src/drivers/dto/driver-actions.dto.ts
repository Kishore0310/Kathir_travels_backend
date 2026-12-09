import { IsBoolean, IsDateString, IsInt, IsNumber, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
export class AvailabilityDto { @ApiProperty() @IsBoolean() online!:boolean }
export class LocationDto { @ApiProperty() @IsNumber() @Min(-90) @Max(90) latitude!:number; @ApiProperty() @IsNumber() @Min(-180) @Max(180) longitude!:number; @ApiProperty() @IsNumber() @Min(0) @Max(1000) accuracy!:number; @ApiProperty({format:'date-time'}) @IsDateString() capturedAt!:string }
export class TripStatusDto { @ApiProperty({enum:['assigned','rejected','DRIVER_ARRIVING','DRIVER_ARRIVED','in_progress','completed']}) @IsString() status!:string }
export class TripProblemDto { @ApiProperty() @IsString() @MinLength(4) @MaxLength(2000) message!:string }
