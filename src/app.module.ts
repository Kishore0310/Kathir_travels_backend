import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { BullModule } from '@nestjs/bullmq';
import { LoggerModule } from 'nestjs-pino';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './database/prisma.module';
import { HealthModule } from './health/health.module';
import { AuthModule } from './auth/auth.module';
import { BookingModule } from './bookings/booking.module';
import { FareModule } from './fares/fare.module';
import { DriverModule } from './drivers/driver.module';
import { DispatchModule } from './dispatch/dispatch.module';
import { TripModule } from './trips/trip.module';
import { PaymentsModule } from './payments/payments.module';
import { NotificationsModule } from './notifications/notifications.module';
import { RbacModule } from './rbac/rbac.module';
import { AdminModule } from './admin/admin.module';
import { SupportModule } from './support/support.module';
import { ReportsModule } from './reports/reports.module';
import { RealtimeModule } from './realtime/realtime.module';
import { SecurityModule } from './security/security.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env.local','.env'] }),
    LoggerModule.forRoot({ pinoHttp: { level: process.env.NODE_ENV === 'production' ? 'info' : 'debug', redact: ['req.headers.authorization','req.headers.cookie','req.body.code','req.body.phone','req.body.mobile','req.body.verificationToken','req.body.razorpaySignature','res.headers.set-cookie'], genReqId: (req) => req.headers['x-request-id']?.toString() ?? randomUUID() } }),
    BullModule.forRootAsync({ inject: [ConfigService], useFactory: (config: ConfigService) => { const u = new URL(config.getOrThrow<string>('REDIS_URL')); return { connection: { host: u.hostname, port: Number(u.port || 6379), username: u.username || undefined, password: u.password || undefined, tls: u.protocol === 'rediss:' ? {} : undefined, maxRetriesPerRequest: null } }; } }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule, SecurityModule, RbacModule, AuthModule, FareModule, BookingModule, DriverModule, DispatchModule, TripModule, PaymentsModule, NotificationsModule, AdminModule, SupportModule, ReportsModule, RealtimeModule, HealthModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
