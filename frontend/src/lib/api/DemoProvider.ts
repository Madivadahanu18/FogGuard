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
  StoppedTraffic,
  TelemetryInput,
} from '@/types/domain';

export class DemoProvider implements DataProvider {
  public readonly kind = 'demo' as const;
  private reports: Report[] = DEMO_REPORTS.map((r) => ({ ...r }));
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
    const report: Report = {
      id: `demo-report-${this.reports.length + 1}`,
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
    this.reports = [report, ...this.reports];
    return report;
  }

  public async getReports(bounds: ReportBounds): Promise<ProviderResult<Report[]>> {
    const withinBounds = this.reports.filter(
      (r) =>
        r.lat >= bounds.min_lat &&
        r.lat <= bounds.max_lat &&
        r.lon >= bounds.min_lon &&
        r.lon <= bounds.max_lon,
    );
    return this.wrap(withinBounds.length > 0 ? withinBounds : this.reports);
  }

  public async confirmReport(reportId: string, _deviceId: string): Promise<Report> {
    const idx = this.reports.findIndex((r) => r.id === reportId);
    if (idx === -1) {
      throw new Error(`Demo report ${reportId} not found`);
    }
    const updated: Report = {
      ...this.reports[idx],
      confirmations: this.reports[idx].confirmations + 1,
      confirmed: true,
    };
    this.reports[idx] = updated;
    return updated;
  }

  public async sendTelemetry(_input: TelemetryInput): Promise<void> {
    return undefined;
  }

  public async getStoppedTraffic(_routeId: string): Promise<ProviderResult<StoppedTraffic[]>> {
    return this.wrap(DEMO_STOPPED_TRAFFIC.filter((s) => s.route_id === DEMO_ROUTE_ID));
  }

  public async createShare(_deviceId: string, lat: number, lon: number): Promise<ShareSession> {
    const shareId = 'demo-share-nh65';
    this.shareLocations.set(shareId, { lat, lon, updated_at: new Date().toISOString() });
    return {
      share_id: shareId,
      url: `/share/${shareId}?demo=1`,
    };
  }

  public async updateShare(shareId: string, lat: number, lon: number): Promise<void> {
    this.shareLocations.set(shareId, { lat, lon, updated_at: new Date().toISOString() });
  }

  public async getShare(shareId: string): Promise<ProviderResult<ShareLocation>> {
    const location = this.shareLocations.get(shareId) ?? {
      lat: interpolateNh65Coord(61)[0],
      lon: interpolateNh65Coord(61)[1],
      updated_at: DEMO_UPDATED_AT,
    };
    return this.wrap(location);
  }

  public async getAdminStats(): Promise<ProviderResult<AdminStats>> {
    return this.wrap({
      ...DEMO_ADMIN_STATS,
      reports_24h: this.reports.length,
      confirmed: this.reports.filter((r) => r.confirmed).length,
    });
  }
}

export const demoProvider = new DemoProvider();
