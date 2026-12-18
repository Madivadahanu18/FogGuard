export type AppMode = 'live' | 'demo';

export type FogLevel = 'very_dense' | 'dense' | 'moderate' | 'mist' | 'none_reported' | 'no_data';

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export type PoiType = 'hospital' | 'clinic' | 'fuel' | 'rest_area' | 'services' | 'police';

export interface LatLon {
  lat: number;
  lon: number;
}

export interface GeocodeResult {
  name: string;
  lat: number;
  lon: number;
  country_code: string;
}

export interface RouteSummary {
  route_id: string;
  from: LatLon;
  to: LatLon;
  country_code?: string;
  distance_km?: number;
  duration_min?: number;
  geometry?: [number, number][];
}

export interface Segment {
  segment_id: string;
  index: number;
  start_km?: number;
  end_km?: number;
  visibility_m: number | null;
  level: FogLevel;
  advisory_speed_kmh: number | null;
  confidence: ConfidenceLevel;
  sources: string[];
  updated_at: string;
  coordinates: [number, number][];
}

export interface Poi {
  id: string;
  name: string;
  type: PoiType;
  lat: number;
  lon: number;
  off_road: boolean;
  verified: boolean;
  trauma_capable?: boolean;
  phone?: string;
  distance_km?: number;
  km_marker?: number;
  address?: string;
}

export interface EmergencyNumbers {
  general: string;
  police: string;
  ambulance: string;
  fire: string;
  highway_helpline?: string;
}

export interface CreateReportInput {
  device_id: string;
  type: string;
  lat: number;
  lon: number;
  visibility_class?: FogLevel;
  note?: string;
}

export interface Report {
  id: string;
  device_id: string;
  type: string;
  lat: number;
  lon: number;
  visibility_class?: FogLevel;
  note?: string;
  confirmations: number;
  confirmed?: boolean;
  verified?: boolean;
  dismissed?: boolean;
  km_marker?: number;
  created_at: string;
}

export interface ReportBounds {
  min_lat: number;
  min_lon: number;
  max_lat: number;
  max_lon: number;
}

export interface TelemetryInput {
  device_id: string;
  lat: number;
  lon: number;
  speed_kmh: number;
  heading: number;
}

export interface StoppedTraffic {
  id: string;
  route_id: string;
  lat: number;
  lon: number;
  km_marker?: number;
  severity?: string;
  detected_at: string;
}

export interface ShareSession {
  share_id: string;
  url: string;
}

export interface ShareLocation {
  lat: number;
  lon: number;
  updated_at: string;
}

export interface AdminStats {
  reports_24h: number;
  confirmed: number;
  dismissed: number;
  active_fog_segments: number;
  reports_by_type?: Record<string, number>;
  [key: string]: unknown;
}

export type SourceHealthStatus = 'healthy' | 'degraded' | 'down';

export interface SourceHealthItem {
  name: string;
  status: SourceHealthStatus;
  last_success_at: string | null;
  detail?: string;
}

export interface UserPosition {
  lat: number;
  lon: number;
  accuracy_m?: number;
  heading?: number | null;
  updated_at: string;
}
