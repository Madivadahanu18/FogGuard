import type {
  AdminStats,
  CreateReportInput,
  EmergencyNumbers,
  GeocodeResult,
  LatLon,
  Poi,
  PoiType,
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

export interface ProviderResult<T> {
  data: T;
  fetched_at: string;
  stale: boolean;
  source: 'live' | 'cache' | 'demo';
}

export interface PoiQuery {
  lat: number;
  lon: number;
  radius_km: number;
  types?: PoiType[];
}

export interface DataProvider {
  readonly kind: 'live' | 'demo';

  geocode(query: string): Promise<ProviderResult<GeocodeResult[]>>;

  createRoute(from: LatLon, to: LatLon): Promise<RouteSummary>;

  getRouteSegments(routeId: string): Promise<ProviderResult<Segment[]>>;

  getPois(query: PoiQuery): Promise<ProviderResult<Poi[]>>;

  getEmergencyNumbers(countryCode: string): Promise<ProviderResult<EmergencyNumbers>>;

  createReport(input: CreateReportInput): Promise<Report>;

  getReports(bounds: ReportBounds): Promise<ProviderResult<Report[]>>;

  confirmReport(reportId: string, deviceId: string): Promise<Report>;

  sendTelemetry(input: TelemetryInput): Promise<void>;

  getStoppedTraffic(routeId: string): Promise<ProviderResult<StoppedTraffic[]>>;

  createShare(deviceId: string, lat: number, lon: number): Promise<ShareSession>;

  updateShare(shareId: string, lat: number, lon: number): Promise<void>;

  getShare(shareId: string): Promise<ProviderResult<ShareLocation>>;

  getAdminStats(): Promise<ProviderResult<AdminStats>>;

  getSourcesHealth(): Promise<ProviderResult<SourceHealthItem[]>>;

  verifyReport(reportId: string, adminKey?: string): Promise<Report>;

  dismissReport(reportId: string, adminKey?: string): Promise<Report>;
}
