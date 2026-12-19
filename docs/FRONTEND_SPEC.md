# FogGuard Frontend Specification & API Contract

## 1. Product Rules

1. **No login or user accounts:** Every device uses an anonymous random UUID stored in `localStorage` (`device_id`). Optional moderation actions forward `X-Admin-Key` from `sessionStorage` when provided.
2. **Honest safety wording:** Never display the words `"safe"` or `"clear"`. Use `"No fog reported"` for ≥ 1000 m visibility, and always show observation age (`updated X min ago`, `Cached — offline` when stale) and confidence level (`High`, `Medium`, `Low`).
3. **Off-road stopping only:** Stopping suggestions must ONLY include off-road places (`off_road === true`, such as fuel station, rest area, services, toll plaza, or dhaba). Never suggest stopping on the road shoulder. Display the `Verified` badge only when `verified === true`.
4. **Medical separation:** Separate trauma-capable hospitals (`type === "hospital"` with `trauma_capable`) from minor-care clinics (`type === "clinic"`).
5. **Data modes & offline integrity:** LIVE mode calls the FastAPI backend (`VITE_API_BASE_URL`) and caches successful GET responses in IndexedDB (`{ data, fetched_at, key }`), serving stale cached data (`stale = true`) if unreachable — never simulated data. Simulated data is permitted ONLY in DEMO mode, which displays a permanent `"DEMO DATA — simulated"` banner.
6. **Driving safety lock:** When `speedKmh > 10`, hide all forms, tabs, and small controls; show only the assertive alert banner, speed panel, big SOS button, and big Voice report button (`>= 56px` touch targets).
7. **Accessibility & colour separation:** Never rely on colour alone — every fog level pairs colour, text label, visibility range, and Leaflet dash pattern. Maintain keyboard navigation, focus rings (`#CC5500`), and accessible contrast.
8. **Theme:** Sage green / concrete grey / burnt amber palette (`src/styles/tokens.css`); fog-level, SOS and alert colours are fixed safety colours.

---

## 2. API Contract

Base URL: `VITE_API_BASE_URL` (JSON over HTTPS; timestamps ISO-8601 UTC; 10s request timeout with 1 automatic retry on network error).

| Method | Path & Query Params | Request Body / Headers | Response Type |
| --- | --- | --- | --- |
| `GET` | `/api/geocode?q={query}` | — | `GeocodeResult[]` |
| `POST` | `/api/route` | `{ from: LatLon, to: LatLon }` | `RouteSummary` |
| `GET` | `/api/route/{route_id}/segments` | — | `Segment[]` |
| `GET` | `/api/pois?lat={lat}&lon={lon}&radius_km={radius_km}&types={comma_separated_types}` (`types` default: `hospital,clinic,fuel,rest_area,services,police`) | — | `Poi[]` |
| `GET` | `/api/emergency-numbers?country_code={code}` | — | `EmergencyNumbers` |
| `GET` | `/api/weather?lat={lat}&lon={lon}` (Open-Meteo) | — | `Weather` |
| `POST` | `/api/reports` | `CreateReportInput` (`{ device_id, type, lat, lon, visibility_class?, note? }`) | `Report` |
| `GET` | `/api/reports?min_lat={min_lat}&min_lon={min_lon}&max_lat={max_lat}&max_lon={max_lon}` | — | `Report[]` |
| `POST` | `/api/reports/{id}/confirm` | `{ device_id: string }` | `Report` |
| `POST` | `/api/telemetry` | `TelemetryInput` (`{ device_id, lat, lon, speed_kmh, heading }`) | `204 No Content` (`void`) |
| `GET` | `/api/route/{route_id}/stopped-traffic` | — | `StoppedTraffic[]` |
| `POST` | `/api/share` | `{ device_id: string, lat: number, lon: number }` | `ShareSession` (`{ share_id, url }`) |
| `PUT` | `/api/share/{id}` | `{ lat: number, lon: number }` | `void` (`204`/`200`) |
| `GET` | `/api/share/{id}` | — | `ShareLocation` (`{ lat, lon, updated_at }`) |
| `GET` | `/api/admin/stats` | — | `AdminStats` |
| `GET` | `/api/admin/sources-health` | — | `SourceHealthItem[]` |
| `POST` | `/api/admin/reports/{id}/verify` | Body `{}` · Optional header `X-Admin-Key: <key>` | `Report` |
| `POST` | `/api/admin/reports/{id}/dismiss` | Body `{}` · Optional header `X-Admin-Key: <key>` | `Report` |

---

## 3. TypeScript Types

Sources: `frontend/src/types/domain.ts`, `frontend/src/lib/api/DataProvider.ts`, plus the `Weather` contract.

```ts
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

export interface WeatherHourlyPoint {
  time: string;
  visibility_m: number | null;
  weather_code: number;
}

export interface Weather {
  lat: number;
  lon: number;
  observed_at: string;
  temperature_c: number;
  relative_humidity: number;
  dew_point_c: number;
  wind_speed_kmh: number;
  weather_code: number;
  weather_text: string;
  is_day: boolean;
  visibility_m: number | null;
  fog_level: FogLevel;
  fog_likely: boolean;
  hourly: WeatherHourlyPoint[];
  source: string;
  fetched_at: string;
  stale: boolean;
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
```

---

## 4. Fog Level Thresholds & Advisory Speeds

Derived from `frontend/src/styles/fogTokens.ts` and `computeAdvisorySpeedKmh` in `frontend/src/lib/geo/route.ts` (note: `frontend/src/lib/geo/fog.ts` is not a separate file; these thresholds live in `fogTokens.ts` and `route.ts`).

| Level (`FogLevel`) | Visibility (m) | Protected Safety Colour | Leaflet Pattern (`dashArray`) | Label |
| --- | --- | --- | --- | --- |
| `very_dense` | `< 50` | `#7F1D1D` | Solid (`undefined`) | `Very dense fog` |
| `dense` | `50–199` | `#DC2626` | Solid (`undefined`) | `Dense fog` |
| `moderate` | `200–499` | `#F97316` | Long dash (`8 4`) | `Moderate fog` |
| `mist` | `500–999` | `#EAB308` | Dotted (`2 6`) | `Mist` |
| `none_reported` | `>= 1000` | `#16A34A` | Solid (`undefined`) | `No fog reported` |
| `no_data` | `null` (Unknown) | `#9CA3AF` | Sparse dots (`1 8`) | `No data` |

### Advisory Speed Calculation (`computeAdvisorySpeedKmh(visibilityM)`)

- `visibility_m === null` or `visibility_m >= 500` → `null` (use posted road speed limit)
- `visibility_m < 50` → `25 km/h`
- `50 <= visibility_m < 100` → `35 km/h`
- `100 <= visibility_m < 200` → `60 km/h`
- `200 <= visibility_m < 500` → `80 km/h`
