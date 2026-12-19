import { apiClient, type ApiClient } from '@/lib/api/apiClient';
import type { DataProvider, PoiQuery, ProviderResult } from '@/lib/api/DataProvider';
import { cacheStore, type CacheStore } from '@/lib/cache/cacheStore';
import type {
  AdminStats,
  CreateReportInput,
  EmergencyNumbers,
  GeocodeResult,
  LatLon,
  Poi,
  Report,
  ReportBounds,
  RouteSummary,
  Segment,
  ShareLocation,
  ShareSession,
  SourceHealthItem,
  StoppedTraffic,
  TelemetryInput,
} from '@/types/domain';

export class LiveProvider implements DataProvider {
  public readonly kind = 'live' as const;
  private readonly client: ApiClient;
  private readonly cache: CacheStore;

  constructor(client: ApiClient = apiClient, cache: CacheStore = cacheStore) {
    this.client = client;
    this.cache = cache;
  }

  private async getWithCache<T>(
    cacheKey: string,
    path: string,
    timeoutMs?: number,
  ): Promise<ProviderResult<T>> {
    try {
      const data = await this.client.request<T>(path, { method: 'GET', timeoutMs });
      const fetchedAt = new Date().toISOString();
      await this.cache.write(cacheKey, data, fetchedAt);
      return {
        data,
        fetched_at: fetchedAt,
        stale: false,
        source: 'live',
      };
    } catch (error) {
      const cached = await this.cache.read<T>(cacheKey);
      if (cached) {
        return {
          data: cached.data,
          fetched_at: cached.fetched_at,
          stale: true,
          source: 'cache',
        };
      }
      throw error;
    }
  }

  public geocode(query: string): Promise<ProviderResult<GeocodeResult[]>> {
    const encoded = encodeURIComponent(query.trim());
    return this.getWithCache<GeocodeResult[]>(
      `geocode:${query.trim().toLowerCase()}`,
      `/api/geocode?q=${encoded}`,
    );
  }

  public createRoute(from: LatLon, to: LatLon): Promise<RouteSummary> {
    return this.client.request<RouteSummary>('/api/route', {
      method: 'POST',
      body: { from, to },
      timeoutMs: 25_000,
    });
  }

  public getRouteSegments(routeId: string): Promise<ProviderResult<Segment[]>> {
    const encoded = encodeURIComponent(routeId);
    return this.getWithCache<Segment[]>(
      `route-segments:${routeId}`,
      `/api/route/${encoded}/segments`,
      25_000,
    );
  }

  public getPois(query: PoiQuery): Promise<ProviderResult<Poi[]>> {
    const clampedRadiusKm = Math.min(25, Math.max(0.5, query.radius_km));
    const params = new URLSearchParams({
      lat: String(query.lat),
      lon: String(query.lon),
      radius_km: String(clampedRadiusKm),
    });
    const types = query.types?.length
      ? query.types.join(',')
      : 'hospital,clinic,fuel,rest_area,services,police';
    params.set('types', types);
    const qs = params.toString();
    return this.getWithCache<Poi[]>(`pois:${qs}`, `/api/pois?${qs}`);
  }

  public getEmergencyNumbers(countryCode: string): Promise<ProviderResult<EmergencyNumbers>> {
    const code = countryCode.trim().toUpperCase() || 'IN';
    return this.getWithCache<EmergencyNumbers>(
      `emergency-numbers:${code}`,
      `/api/emergency-numbers?country_code=${encodeURIComponent(code)}`,
    );
  }

  public createReport(input: CreateReportInput): Promise<Report> {
    return this.client.post<Report>('/api/reports', input);
  }

  public getReports(bounds: ReportBounds): Promise<ProviderResult<Report[]>> {
    const params = new URLSearchParams({
      min_lat: String(bounds.min_lat),
      min_lon: String(bounds.min_lon),
      max_lat: String(bounds.max_lat),
      max_lon: String(bounds.max_lon),
    });
    const qs = params.toString();
    return this.getWithCache<Report[]>(`reports:${qs}`, `/api/reports?${qs}`);
  }

  public confirmReport(reportId: string, deviceId: string): Promise<Report> {
    return this.client.post<Report>(`/api/reports/${encodeURIComponent(reportId)}/confirm`, {
      device_id: deviceId,
    });
  }

  public sendTelemetry(input: TelemetryInput): Promise<void> {
    return this.client.post<void>('/api/telemetry', input);
  }

  public getStoppedTraffic(routeId: string): Promise<ProviderResult<StoppedTraffic[]>> {
    return this.getWithCache<StoppedTraffic[]>(
      `stopped-traffic:${routeId}`,
      `/api/route/${encodeURIComponent(routeId)}/stopped-traffic`,
    );
  }

  public createShare(deviceId: string, lat: number, lon: number): Promise<ShareSession> {
    return this.client.post<ShareSession>('/api/share', { device_id: deviceId, lat, lon });
  }

  public updateShare(shareId: string, lat: number, lon: number): Promise<void> {
    return this.client.put<void>(`/api/share/${encodeURIComponent(shareId)}`, { lat, lon });
  }

  public getShare(shareId: string): Promise<ProviderResult<ShareLocation>> {
    return this.getWithCache<ShareLocation>(
      `share:${shareId}`,
      `/api/share/${encodeURIComponent(shareId)}`,
    );
  }

  public getAdminStats(): Promise<ProviderResult<AdminStats>> {
    return this.getWithCache<AdminStats>('admin:stats', '/api/admin/stats');
  }

  public getSourcesHealth(): Promise<ProviderResult<SourceHealthItem[]>> {
    return this.getWithCache<SourceHealthItem[]>(
      'admin:sources-health',
      '/api/admin/sources-health',
    );
  }

  public verifyReport(reportId: string, adminKey?: string): Promise<Report> {
    const headers = adminKey ? { 'X-Admin-Key': adminKey } : undefined;
    return this.client.post<Report>(
      `/api/admin/reports/${encodeURIComponent(reportId)}/verify`,
      {},
      headers,
    );
  }

  public dismissReport(reportId: string, adminKey?: string): Promise<Report> {
    const headers = adminKey ? { 'X-Admin-Key': adminKey } : undefined;
    return this.client.post<Report>(
      `/api/admin/reports/${encodeURIComponent(reportId)}/dismiss`,
      {},
      headers,
    );
  }
}

export const liveProvider = new LiveProvider();
