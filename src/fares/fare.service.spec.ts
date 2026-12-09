import { BookingType, VehicleCategory } from '@prisma/client';
import { FareService } from './fare.service';

describe('FareService',()=>{
 const now=new Date();
 const rule={id:'rule',bookingType:BookingType.OUTSTATION_ONE_WAY,category:VehicleCategory.SEDAN,baseFare:100,perKm:10,perMinute:1,hourlyRate:0,waitingPerHour:0,driverAllowance:50,tollEstimate:20,parkingEstimate:10,discountPercent:0,driverCommissionPercent:20,taxPercent:5,minimumFare:0};
 let db:any,routes:any,config:any,service:FareService;
 beforeEach(()=>{db={fareRule:{findFirst:jest.fn().mockResolvedValue(rule)},fareQuote:{create:jest.fn().mockResolvedValue({})}};routes={estimate:jest.fn().mockResolvedValue({distanceKm:20,durationMins:30,source:'test',origin:{latitude:11,longitude:76},destination:{latitude:12,longitude:77}})};config={get:jest.fn((_key:string,fallback:number)=>fallback)};service=new FareService(db,routes,config)});
 it('calculates a transparent total and stores the immutable quote breakdown',async()=>{
  const result=await service.estimate({category:VehicleCategory.SEDAN,type:'One way',pickup:'A',drop:'B'});
  expect(result).toMatchObject({base:100,distance:200,time:30,allowance:50,toll:20,parking:10,taxes:20.5,total:430.5,estimated:true});
  expect(db.fareQuote.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({bookingType:BookingType.OUTSTATION_ONE_WAY,category:VehicleCategory.SEDAN,total:430.5,breakdown:expect.objectContaining({pickup:'A',drop:'B',estimated:true})})}));
 });
 it('rejects a fare quote after its expiry',async()=>{
  db.fareQuote.findUnique=jest.fn().mockResolvedValue({id:'q',expiresAt:new Date(now.getTime()-1000),consumedAt:null});
  await expect(service.getValidQuote('q')).rejects.toThrow('expired');
 });
});
