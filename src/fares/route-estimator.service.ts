import { BadGatewayException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Logger } from 'nestjs-pino';

type LatLng = { latitude: number; longitude: number };
type RouteEstimate = {
  distanceKm: number;
  durationMins: number;
  source: string;
  origin: LatLng;
  destination: LatLng;
};

@Injectable()
export class RouteEstimatorService {
  private readonly geocodeCache = new Map<string, { value: LatLng; expiresAt: number }>();
  private readonly routeCache = new Map<string, { value: RouteEstimate; expiresAt: number }>();
  private readonly cacheTtlMs = 15 * 60_000;
  private readonly maxCacheEntries = 1000;

  constructor(private readonly config: ConfigService, private readonly logger: Logger) {}

  private setBoundedCache<T>(cache: Map<string, { value: T; expiresAt: number }>, key: string, value: T) {
    if (cache.size >= this.maxCacheEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
    cache.set(key, { value, expiresAt: Date.now() + this.cacheTtlMs });
  }

  private async fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 5000): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  private async geocodeGoogle(address: string, key: string): Promise<LatLng> {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${encodeURIComponent(key)}`;
    const res = await fetch(url);
    if (!res.ok) throw new BadGatewayException('Route service is unavailable.');
    const body = (await res.json()) as {
      status: string;
      results?: { geometry: { location: { lat: number; lng: number } } }[];
    };
    if (body.status !== 'OK' || !body.results?.[0]) {
      throw new BadGatewayException(`Could not find the location: ${address}`);
    }
    return {
      latitude: body.results[0].geometry.location.lat,
      longitude: body.results[0].geometry.location.lng,
    };
  }

  private async geocodeOsm(address: string): Promise<LatLng> {
    const cacheKey = address.trim().toLowerCase();
    const cached = this.geocodeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.value;

    const headers = { 'User-Agent': 'KathirTravels/1.0 (dev-route-estimator)' };
    // Prefer Indian matches first so city names like "Salem" resolve to Tamil Nadu rather than Oregon.
    const indiaUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address)}&countrycodes=in&format=jsonv2&limit=1`;
    let res = await this.fetchWithTimeout(indiaUrl, { headers });
    if (!res.ok) throw new BadGatewayException('Route service is unavailable.');
    let body = (await res.json()) as { lat: string; lon: string }[];
    if (!body[0]) {
      const globalUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address)}&format=jsonv2&limit=1`;
      res = await this.fetchWithTimeout(globalUrl, { headers });
      if (!res.ok) throw new BadGatewayException('Route service is unavailable.');
      body = (await res.json()) as { lat: string; lon: string }[];
    }
    const match = body[0];
    if (!match) throw new BadGatewayException(`Could not find the location: ${address}`);
    const coords = { latitude: Number(match.lat), longitude: Number(match.lon) };
    this.setBoundedCache(this.geocodeCache, cacheKey, coords);
    return coords;
  }

  private async estimateWithGoogle(pickup: string, drop: string, key: string): Promise<RouteEstimate> {
    const [origin, destination] = await Promise.all([
      this.geocodeGoogle(pickup, key),
      this.geocodeGoogle(drop, key),
    ]);
    const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration',
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: origin.latitude, longitude: origin.longitude } } },
        destination: { location: { latLng: { latitude: destination.latitude, longitude: destination.longitude } } },
        travelMode: 'DRIVE',
        routingPreference: 'TRAFFIC_AWARE',
        computeAlternativeRoutes: false,
        languageCode: 'en-IN',
        units: 'METRIC',
      }),
    });
    if (!res.ok) throw new Error(`Route API status ${res.status}`);
    const data = (await res.json()) as { routes?: { distanceMeters: number; duration: string }[] };
    const route = data.routes?.[0];
    if (!route) throw new Error('No route found.');
    const seconds = Number.parseInt(route.duration.replace('s', ''), 10);
    return {
      distanceKm: Number((route.distanceMeters / 1000).toFixed(2)),
      durationMins: Math.max(1, Math.ceil(seconds / 60)),
      source: 'GOOGLE_ROUTES',
      origin,
      destination,
    };
  }

  private async estimateWithOsm(pickup: string, drop: string): Promise<RouteEstimate> {
    const cacheKey = `${pickup.trim().toLowerCase()}->${drop.trim().toLowerCase()}`;
    const cached = this.routeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.value;

    // Query sequentially to respect Nominatim's 1 req/s usage policy in local dev.
    const origin = await this.geocodeOsm(pickup);
    const destination = await this.geocodeOsm(drop);
    const url = `https://router.project-osrm.org/route/v1/driving/${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}?overview=false`;
    const res = await this.fetchWithTimeout(url);
    if (!res.ok) throw new Error(`OSRM status ${res.status}`);
    const data = (await res.json()) as { code?: string; routes?: { distance: number; duration: number }[] };
    const route = data.routes?.[0];
    if (data.code !== 'Ok' || !route) throw new Error('No route found.');
    const estimate: RouteEstimate = {
      distanceKm: Number((route.distance / 1000).toFixed(2)),
      durationMins: Math.max(1, Math.ceil(route.duration / 60)),
      source: 'OSRM',
      origin,
      destination,
    };
    this.setBoundedCache(this.routeCache, cacheKey, estimate);
    return estimate;
  }

  async estimate(pickup: string, drop: string): Promise<RouteEstimate> {
    const key = this.config.get<string>('GOOGLE_ROUTES_API_KEY');
    if (!key && this.config.get<string>('NODE_ENV') === 'production') {
      throw new ServiceUnavailableException(
        'Route estimation is not configured. Add GOOGLE_ROUTES_API_KEY to enable fare quotes.',
      );
    }
    try {
      return key ? await this.estimateWithGoogle(pickup, drop, key) : await this.estimateWithOsm(pickup, drop);
    } catch (error) {
      this.logger.error({ err: error }, 'Route estimate failed');
      if (error instanceof BadGatewayException || error instanceof ServiceUnavailableException) throw error;
      throw new BadGatewayException('Unable to calculate this route right now.');
    }
  }
}
