import { Body, Controller, Get, Header, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../security/security.decorators';
import { FareEstimateDto } from './dto/fare-estimate.dto';
import { FareService } from './fare.service';
@ApiTags('fares')
@Controller({path:'fares',version:'1'})
export class FareController {
  constructor(private readonly fares:FareService){}
  @Public() @Get('standard-trips') @Header('Cache-Control','public, max-age=60, stale-while-revalidate=300') @ApiOperation({summary:'List standard fixed-fare Sedan packages'}) standardTrips(){return this.fares.listStandardTrips()}
  @Public() @Post('estimate') @ApiOperation({summary:'Calculate fare from standard trip packages or Rs 12/km Sedan rate'}) estimate(@Body() dto:FareEstimateDto){return this.fares.estimate(dto)}
}
