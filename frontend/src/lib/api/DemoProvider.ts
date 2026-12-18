import type { DataProvider, PoiQuery, ProviderResult } from '@/lib/api/DataProvider';
import {
  DEMO_ADMIN_STATS,
  DEMO_EMERGENCY_NUMBERS_IN,
  DEMO_GEOCODE_PLACES,
  DEMO_POIS,
  DEMO_REPORTS,
  DEMO_ROUTE,
  DEMO_ROUTE_ID,
  DEMO_SEGMENTS,
  DEMO_STOPPED_TRAFFIC,
  DEMO_UPDATED_AT,
  getDemoSourcesHealth,
  interpolateNh65Coord,
} from '@/lib/api/demoFixtures';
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

const DEMO_REPORTS_STORAGE_KEY = 'fogguard:demo_reports_v1';
const DEMO_SHARES_STORAGE_KEY = 'fogguard:demo_shares_v1';

function buildInitialDemoReports(): Report[] {
  const sevenMinutesAgo = new Date(Date.now() - 7 * 60_000).toISOString();
  return DEMO_REPORTS.map((r) => ({ ...r, created_at: sevenMinutesAgo }));
}

export class DemoProvider implements DataProvider {
  public readonly kind = 'demo' as const;
  private memoryReports: Report[] = buildInitialDemoReports();
  private shareLocations = new Map<string, ShareLocation>([
    [
      'demo-share-nh65',
      {
        lat: interpolateNh65Coord(61)[0],
        lon: interpolateNh65Coord(61)[1],
        updated_at: DEMO_UPDATED_AT,
      },
    ],
  ]);

  private loadReports(): Report[] {
    if (typeof window === 'undefined') {
      return this.memoryReports;
    }
    try {
      const raw = window.localStorage.getItem(DEMO_REPORTS_STORAGE_KEY);
      if (!raw) {
        const seeded = buildInitialDemoReports();
        window.localStorage.setItem(DEMO_REPORTS_STORAGE_KEY, JSON.stringify(seeded));
        this.memoryReports = seeded;
        return seeded;
      }
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.memoryReports = parsed as Report[];
        return this.memoryReports;
      }
    } catch {
      // fall back to memoryReports
    }
    return this.memoryReports;
  }

  private saveReports(reports: Report[]): void {
    this.memoryReports = reports;
    if (typeof window === 'undefined') {
      return;
    }
    try {
      window.localStorage.setItem(DEMO_REPORTS_STORAGE_KEY, JSON.stringify(reports));
    } catch {
      // ignore storage errors
    }
  }

  private wrap<T>(data: T): ProviderResult<T> {
    return {
      data,
      fetched_at: DEMO_UPDATED_AT,
      stale: false,
      source: 'demo',
    };
  }

  public async geocode(query: string): Promise<ProviderResult<GeocodeResult[]>> {
    const normalized = query.trim().toLowerCase();
    const matches = normalized
      ? DEMO_GEOCODE_PLACES.filter((place) => place.name.toLowerCase().includes(normalized))
      : DEMO_GEOCODE_PLACES;
    return this.wrap(matches.length > 0 ? matches : DEMO_GEOCODE_PLACES.slice(0, 2));
  }

  public async createRoute(_from: LatLon, _to: LatLon): Promise<RouteSummary> {
    return { ...DEMO_ROUTE };
  }

  public async getRouteSegments(_routeId: string): Promise<ProviderResult<Segment[]>> {
    return this.wrap(DEMO_SEGMENTS);
  }

  public async getPois(query: PoiQuery): Promise<ProviderResult<Poi[]>> {
    const filtered = query.types?.length
      ? DEMO_POIS.filter((poi) => query.types?.includes(poi.type))
      : DEMO_POIS;
    return this.wrap(filtered);
  }

  public async getEmergencyNumbers(
    _countryCode: string,
  ): Promise<ProviderResult<EmergencyNumbers>> {
    return this.wrap(DEMO_EMERGENCY_NUMBERS_IN);
  }

  public async createReport(input: CreateReportInput): Promise<Report> {
    const current = this.loadReports();
    const report: Report = {
      id: `demo-report-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      device_id: input.device_id,
      type: input.type,
      lat: input.lat,
      lon: input.lon,
      visibility_class: input.visibility_class,
      note: input.note,
      confirmations: 1,
      confirmed: false,
      dismissed: false,
      created_at: new Date().toISOString(),
    };
    this.saveReports([report, ...current]);
    return report;
  }

  public async getReports(bounds: ReportBounds): Promise<ProviderResult<Report[]>> {
    const current = this.loadReports();
    const withinBounds = current.filter(
      (r) =>
        r.lat >= bounds.min_lat &&
        r.lat <= bounds.max_lat &&
        r.lon >= bounds.min_lon &&
        r.lon <= bounds.max_lon,
    );
    return this.wrap(withinBounds.length > 0 ? withinBounds : current);
  }

  public async confirmReport(reportId: string, _deviceId: string): Promise<Report> {
    const current = this.loadReports();
    const idx = current.findIndex((r) => r.id === reportId);
    if (idx === -1) {
      throw new Error(`Demo report ${reportId} not found`);
    }
    const nextConfirmations = current[idx].confirmations + 1;
    const updated: Report = {
      ...current[idx],
      confirmations: nextConfirmations,
      confirmed: nextConfirmations >= 2,
    };
    const nextList = [...current];
    nextList[idx] = updated;
    this.saveReports(nextList);
    return updated;
  }

  public async sendTelemetry(_input: TelemetryInput): Promise<void> {
    return undefined;
  }

  public async getStoppedTraffic(_routeId: string): Promise<ProviderResult<StoppedTraffic[]>> {
    return this.wrap(DEMO_STOPPED_TRAFFIC.filter((s) => s.route_id === DEMO_ROUTE_ID));
  }

  private loadShares(): Record<string, ShareLocation> {
    const fallback: Record<string, ShareLocation> = Object.fromEntries(
      this.shareLocations.entries(),
    );
    if (typeof window === 'undefined') {
      return fallback;
    }
    try {
      const raw = window.localStorage.getItem(DEMO_SHARES_STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null) {
        return parsed as Record<string, ShareLocation>;
      }
    } catch {
      // ignore storage errors
    }
    return fallback;
  }

  private saveShare(shareId: string, location: ShareLocation): void {
    this.shareLocations.set(shareId, location);
    if (typeof window === 'undefined') return;
    try {
      const current = this.loadShares();
      current[shareId] = location;
      window.localStorage.setItem(DEMO_SHARES_STORAGE_KEY, JSON.stringify(current));
    } catch {
      // ignore storage errors
    }
  }

  public async createShare(_deviceId: string, lat: number, lon: number): Promise<ShareSession> {
    const shareId = 'demo-share-nh65';
    this.saveShare(shareId, { lat, lon, updated_at: new Date().toISOString() });
    return {
      share_id: shareId,
      url: `/share/${shareId}?demo=1`,
    };
  }

  public async updateShare(shareId: string, lat: number, lon: number): Promise<void> {
    this.saveShare(shareId, { lat, lon, updated_at: new Date().toISOString() });
  }

  public async getShare(shareId: string): Promise<ProviderResult<ShareLocation>> {
    const shares = this.loadShares();
    const location = shares[shareId] ?? {
      lat: interpolateNh65Coord(61)[0],
      lon: interpolateNh65Coord(61)[1],
      updated_at: new Date().toISOString(),
    };
    return this.wrap(location);
  }

  public async getAdminStats(): Promise<ProviderResult<AdminStats>> {
    const current = this.loadReports();
    const byType: Record<string, number> = {};
    for (const r of current) {
      byType[r.type] = (byType[r.type] ?? 0) + 1;
    }
    return {
      data: {
        ...DEMO_ADMIN_STATS,
        reports_24h: current.length,
        confirmed: current.filter((r) => (r.confirmed || r.confirmations >= 2) && !r.dismissed)
          .length,
        dismissed: current.filter((r) => r.dismissed).length,
        reports_by_type: byType,
      },
      fetched_at: new Date().toISOString(),
      stale: false,
      source: 'demo',
    };
  }

  public async getSourcesHealth(): Promise<ProviderResult<SourceHealthItem[]>> {
    return {
      data: getDemoSourcesHealth(),
      fetched_at: new Date().toISOString(),
      stale: false,
      source: 'demo',
    };
  }

  public async verifyReport(reportId: string, _adminKey?: string): Promise<Report> {
    const current = this.loadReports();
    const idx = current.findIndex((r) => r.id === reportId);
    if (idx === -1) {
      throw new Error(`Demo report ${reportId} not found`);
    }
    const updated: Report = {
      ...current[idx],
      confirmations: Math.max(2, current[idx].confirmations),
      confirmed: true,
      verified: true,
      dismissed: false,
    };
    const next = [...current];
    next[idx] = updated;
    this.saveReports(next);
    return updated;
  }

  public async dismissReport(reportId: string, _adminKey?: string): Promise<Report> {
    const current = this.loadReports();
    const idx = current.findIndex((r) => r.id === reportId);
    if (idx === -1) {
      throw new Error(`Demo report ${reportId} not found`);
    }
    const updated: Report = {
      ...current[idx],
      confirmed: false,
      verified: false,
      dismissed: true,
    };
    const next = [...current];
    next[idx] = updated;
    this.saveReports(next);
    return updated;
  }
}

export const demoProvider = new DemoProvider();
