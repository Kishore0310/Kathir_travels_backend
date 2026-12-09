import { BookingStatus } from '@prisma/client';
import { ConflictException } from '@nestjs/common';
const transitions:Record<BookingStatus,BookingStatus[]>={
 [BookingStatus.PENDING]:[BookingStatus.CONFIRMED,BookingStatus.CANCELLED],
 [BookingStatus.CONFIRMED]:[BookingStatus.DRIVER_ASSIGNED,BookingStatus.CANCELLED],
 [BookingStatus.DRIVER_ASSIGNED]:[BookingStatus.DRIVER_ARRIVING,BookingStatus.DRIVER_ARRIVED,BookingStatus.IN_PROGRESS,BookingStatus.CANCELLED],
 [BookingStatus.DRIVER_ARRIVING]:[BookingStatus.DRIVER_ARRIVED,BookingStatus.CANCELLED],
 [BookingStatus.DRIVER_ARRIVED]:[BookingStatus.IN_PROGRESS,BookingStatus.CANCELLED],
 [BookingStatus.IN_PROGRESS]:[BookingStatus.COMPLETED],
 [BookingStatus.COMPLETED]:[],[BookingStatus.CANCELLED]:[],
};
export function assertBookingTransition(from:BookingStatus,to:BookingStatus){if(!transitions[from]?.includes(to))throw new ConflictException(`Booking cannot transition from ${from} to ${to}.`)}
export function allowedTransitions(from:BookingStatus){return transitions[from]??[]}
