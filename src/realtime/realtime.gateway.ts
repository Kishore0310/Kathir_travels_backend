import { Logger, type MessageEvent } from '@nestjs/common';
import { OnGatewayConnection, OnGatewayDisconnect, SubscribeMessage, WebSocketGateway, WebSocketServer, ConnectedSocket, MessageBody } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { BookingStatus, OtpPurpose, UserRole } from '@prisma/client';
import { concat, filter, interval, map, merge, of, Subject, type Observable } from 'rxjs';
import { PrismaService } from '../database/prisma.module';
import { SessionService, ADMIN_COOKIE, DRIVER_COOKIE, digest } from '../security/session.service';
import type { AuthPrincipal } from '../security/security.types';

function cookieMap(raw?: string) {
  return Object.fromEntries(
    (raw ?? '')
      .split(';')
      .map((v) => v.trim())
      .filter(Boolean)
      .map((v) => {
        const i = v.indexOf('=');
        return [decodeURIComponent(v.slice(0, i)), decodeURIComponent(v.slice(i + 1))];
      }),
  );
}

type SocketPayload = { reference?: string; verificationToken?: string };
type BusEnvelope = {
  event: string;
  payload: Record<string, unknown>;
  driverId?: string | null;
  bookingId?: string | null;
  reference?: string | null;
  userId?: string | null;
};

@WebSocketGateway({
  namespace: '/ops',
  cors: {
    origin: process.env.NODE_ENV !== 'production' ? true : (process.env.WEB_ORIGINS ?? 'http://localhost:3000').split(',').map((x) => x.trim()),
    credentials: true,
  },
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server!: Server;
  private readonly logger = new Logger(RealtimeGateway.name);
  private readonly adminBus$ = new Subject<BusEnvelope>();
  private readonly driverBus$ = new Subject<BusEnvelope>();
  private readonly bookingBus$ = new Subject<BusEnvelope>();
  private readonly liveSecret = process.env.SESSION_SECRET ?? process.env.JWT_SECRET ?? 'kathir-travels-live-stream-dev';

  constructor(
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket) {
    const cookies = cookieMap(client.handshake.headers.cookie);
    const token = cookies[ADMIN_COOKIE] ?? cookies[DRIVER_COOKIE] ?? (client.handshake.auth?.sessionToken as string | undefined);
    if (!token) return;
    try {
      client.data.principal = await this.sessions.validate(token);
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(_client: Socket) {}

  @SubscribeMessage('driver:subscribe')
  async driverSubscribe(@ConnectedSocket() client: Socket) {
    const user = client.data.principal as AuthPrincipal | undefined;
    if (!user || user.role !== UserRole.DRIVER || !user.driverId) return { ok: false, error: 'forbidden' };
    await client.join(`driver:${user.driverId}`);
    return { ok: true };
  }

  @SubscribeMessage('admin:subscribe')
  async adminSubscribe(@ConnectedSocket() client: Socket) {
    const user = client.data.principal as AuthPrincipal | undefined;
    if (!user || (user.role !== UserRole.ADMIN && user.role !== UserRole.DISPATCH) || !user.permissions.includes('dashboard.read')) {
      return { ok: false, error: 'forbidden' };
    }
    await client.join('admin:operations');
    return { ok: true };
  }

  @SubscribeMessage('booking:subscribe')
  async bookingSubscribe(@ConnectedSocket() client: Socket, @MessageBody() payload: SocketPayload) {
    if (!payload.reference || !payload.verificationToken) return { ok: false, error: 'verification_required' };
    const grant = await this.prisma.verificationGrant.findUnique({ where: { tokenHash: digest(payload.verificationToken) } });
    if (!grant || grant.purpose !== OtpPurpose.CUSTOMER_LOOKUP || grant.expiresAt <= new Date()) return { ok: false, error: 'verification_expired' };
    const booking = await this.prisma.booking.findFirst({ where: { reference: payload.reference.toUpperCase(), contact: { phone: grant.phone } }, select: { id: true } });
    if (!booking) return { ok: false, error: 'booking_not_found' };
    await client.join(`booking:${booking.id}`);
    return { ok: true };
  }

  createBookingStreamToken(reference: string, ttlSeconds = 3600 * 12) {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const norm = reference.trim().toUpperCase();
    const sig = createHmac('sha256', this.liveSecret).update(`${norm}:${exp}`).digest('hex');
    return `${exp}.${sig}`;
  }

  verifyBookingStreamToken(reference: string, token?: string): boolean {
    if (!token || !token.includes('.')) return false;
    const [expStr, sig] = token.split('.', 2);
    const exp = Number(expStr);
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
    const expected = createHmac('sha256', this.liveSecret).update(`${reference.trim().toUpperCase()}:${exp}`).digest('hex');
    if (sig.length !== expected.length) return false;
    return timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  }

  private toSseStream(events$: Observable<BusEnvelope>): Observable<MessageEvent> {
    const hello$ = of<MessageEvent>({ data: { event: 'connected', ts: new Date().toISOString() } });
    const mapped$ = events$.pipe(map((env): MessageEvent => ({ data: { event: env.event, ...env.payload } })));
    const ping$ = interval(20_000).pipe(map((): MessageEvent => ({ data: { event: 'ping', ts: new Date().toISOString() } })));
    return concat(hello$, merge(mapped$, ping$));
  }

  streamAdmin(): Observable<MessageEvent> {
    return this.toSseStream(this.adminBus$.asObservable());
  }

  streamDriver(driverId: string): Observable<MessageEvent> {
    return this.toSseStream(this.driverBus$.pipe(filter((env) => env.driverId === driverId)));
  }

  streamCustomer(userId: string): Observable<MessageEvent> {
    return this.toSseStream(this.bookingBus$.pipe(filter((env) => env.userId === userId)));
  }

  streamBookingByReference(reference: string): Observable<MessageEvent> {
    const upper = reference.trim().toUpperCase();
    return this.toSseStream(this.bookingBus$.pipe(filter((env) => env.reference?.toUpperCase() === upper)));
  }

  publishNewBooking(payload: Record<string, unknown>) {
    const eventPayload = { ...payload, emittedAt: new Date().toISOString() };
    this.server?.to('admin:operations').emit('booking:created', eventPayload);
    this.adminBus$.next({ event: 'booking:created', payload: eventPayload });
    if (typeof payload.userId === 'string' && payload.userId) {
      this.bookingBus$.next({
        event: 'booking:created',
        payload: eventPayload,
        userId: payload.userId,
        bookingId: typeof payload.id === 'string' ? payload.id : undefined,
        reference: typeof payload.reference === 'string' ? payload.reference : undefined,
      });
    }
  }

  sendDriverRequest(driverId: string, payload: Record<string, unknown>) {
    const eventPayload = { ...payload, driverId, emittedAt: new Date().toISOString() };
    this.server?.to(`driver:${driverId}`).emit('trip:request', eventPayload);
    this.server?.to('admin:operations').emit('dispatch:offer', eventPayload);
    this.driverBus$.next({ event: 'trip:request', driverId, payload: eventPayload });
    this.adminBus$.next({ event: 'dispatch:offer', payload: eventPayload });
  }

  sendDriverAssigned(driverId: string, payload: Record<string, unknown>) {
    const eventPayload = { ...payload, driverId, emittedAt: new Date().toISOString() };
    this.server?.to(`driver:${driverId}`).emit('trip:assigned', eventPayload);
    this.driverBus$.next({ event: 'trip:assigned', driverId, payload: eventPayload });
    this.server?.to('admin:operations').emit('booking:updated', eventPayload);
    this.adminBus$.next({ event: 'booking:updated', payload: eventPayload });
  }

  publishBookingStatus(bookingId: string, reference: string, status: string, extra?: Record<string, unknown>) {
    const event = { bookingId, reference, status, ...(extra ?? {}), updatedAt: new Date().toISOString() };
    this.server?.to(`booking:${bookingId}`).emit('booking:status', event);
    this.server?.to('admin:operations').emit('booking:status', event);
    this.adminBus$.next({ event: 'booking:status', payload: event });

    const driverId = typeof extra?.driverId === 'string' ? extra.driverId : undefined;
    if (driverId) {
      this.server?.to(`driver:${driverId}`).emit('trip:updated', event);
      this.driverBus$.next({ event: 'trip:updated', driverId, payload: event });
    }

    const userId = typeof extra?.userId === 'string' ? extra.userId : undefined;
    this.bookingBus$.next({
      event: 'booking:status',
      bookingId,
      reference,
      userId,
      payload: event,
    });
  }

  async publishDriverLocation(driverId: string, lat: number, lng: number, recordedAt: string) {
    const active = await this.prisma.booking.findFirst({
      where: { assignedDriverId: driverId, status: BookingStatus.IN_PROGRESS },
      select: { id: true, reference: true, userId: true },
    });
    if (!active) return;
    const payload = { bookingReference: active.reference, driverId, bookingId: active.id, lat, lng, recordedAt };
    this.server?.to(`booking:${active.id}`).emit('driver:location', payload);
    this.server?.to('admin:operations').emit('driver:location', payload);
    this.bookingBus$.next({
      event: 'driver:location',
      bookingId: active.id,
      reference: active.reference,
      userId: active.userId,
      payload,
    });
    this.adminBus$.next({ event: 'driver:location', payload });
  }

  publishOperational(event: string, payload: Record<string, unknown>) {
    this.server?.to('admin:operations').emit(event, payload);
    this.adminBus$.next({ event, payload });
  }
}
