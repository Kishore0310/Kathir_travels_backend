import { BookingStatus } from '@prisma/client';
import { assertBookingTransition } from './booking-state';

describe('booking state machine',()=>{
 it('accepts only configured forward status changes',()=>{
  expect(()=>assertBookingTransition(BookingStatus.CONFIRMED,BookingStatus.DRIVER_ASSIGNED)).not.toThrow();
  expect(()=>assertBookingTransition(BookingStatus.IN_PROGRESS,BookingStatus.COMPLETED)).not.toThrow();
 });
 it('rejects skipped, backwards, and terminal transitions',()=>{
  expect(()=>assertBookingTransition(BookingStatus.CONFIRMED,BookingStatus.IN_PROGRESS)).toThrow();
  expect(()=>assertBookingTransition(BookingStatus.COMPLETED,BookingStatus.CONFIRMED)).toThrow();
  expect(()=>assertBookingTransition(BookingStatus.CANCELLED,BookingStatus.CONFIRMED)).toThrow();
 });
});
