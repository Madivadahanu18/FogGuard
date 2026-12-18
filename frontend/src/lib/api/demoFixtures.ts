import { buildRouteIndex, interpolateAlongRoute } from '@/lib/geo/route';
import type {
  AdminStats,
  ConfidenceLevel,
  EmergencyNumbers,
  FogLevel,
  GeocodeResult,
  Poi,
  Report,
  RouteSummary,
  Segment,
  SourceHealthItem,
  StoppedTraffic,
} from '@/types/domain';

export const DEMO_ROUTE_ID = 'demo-nh65-vja-hyd';
export const DEMO_TOTAL_DISTANCE_KM = 275;
export const DEMO_UPDATED_AT = '2026-12-18T03:45:00.000Z';

const NH65_POLYLINE: [number, number][] = [
  [16.5062, 80.648], // Vijayawada
  [16.588, 80.525], // Ibrahimpatnam
  [16.678, 80.382], // Kanchikacherla
  [16.774, 80.285], // Nandigama
  [16.892, 80.098], // Jaggayyapeta
  [16.955, 80.025], // Kodad east
  [17.001, 79.88], // Kodad -> Suryapet
  [17.1415, 79.6236], // Suryapet
  [17.167, 79.429], // Nakrekal
  [17.224, 79.131], // Chityal
  [17.2515, 78.898], // Choutuppal
  [17.333, 78.582], // Hayathnagar / LB Nagar
  [17.385, 78.4867], // Hyderabad
];

const NH65_INDEX = buildRouteIndex(NH65_POLYLINE);

export function interpolateNh65Coord(km: number): [number, number] {
  const clamped = Math.max(0, Math.min(DEMO_TOTAL_DISTANCE_KM, km));
  const scaledGeoKm = (clamped / DEMO_TOTAL_DISTANCE_KM) * NH65_INDEX.totalKm;
  const pt = interpolateAlongRoute(NH65_POLYLINE, scaledGeoKm);
  return [Number(pt.lat.toFixed(5)), Number(pt.lon.toFixed(5))];
}

interface CorridorRule {
  startKm: number;
  endKm: number;
  level: FogLevel;
  visibilityM: number | null;
  advisorySpeedKmh: number | null;
  confidence: ConfidenceLevel;
  sources: string[];
}

const CORRIDOR_RULES: CorridorRule[] = [
  {
    startKm: 0,
    endKm: 35,
    level: 'none_reported',
    visibilityM: 3500,
    advisorySpeedKmh: null,
    confidence: 'high',
    sources: ['open-meteo', 'metar-vobz'],
  },
  {
    startKm: 35,
    endKm: 48,
    level: 'mist',
    visibilityM: 720,
    advisorySpeedKmh: null,
    confidence: 'medium',
    sources: ['open-meteo'],
  },
  {
    startKm: 48,
    endKm: 60,
    level: 'dense',
    visibilityM: 120,
    advisorySpeedKmh: 60,
    confidence: 'high',
    sources: ['open-meteo', 'driver-reports'],
  },
  {
    startKm: 60,
    endKm: 66,
    level: 'very_dense',
    visibilityM: 40,
    advisorySpeedKmh: 25,
    confidence: 'high',
    sources: ['open-meteo', 'driver-reports', 'telemetry'],
  },
  {
    startKm: 66,
    endKm: 90,
    level: 'moderate',
    visibilityM: 320,
    advisorySpeedKmh: 80,
    confidence: 'medium',
    sources: ['open-meteo'],
  },
  {
    startKm: 90,
    endKm: 245,
    level: 'none_reported',
    visibilityM: 4200,
    advisorySpeedKmh: null,
    confidence: 'high',
    sources: ['open-meteo', 'metar-vohs'],
  },
  {
    startKm: 245,
    endKm: 275,
    level: 'no_data',
    visibilityM: null,
    advisorySpeedKmh: null,
    confidence: 'low',
    sources: [],
  },
];

function buildSegments(): Segment[] {
  const segments: Segment[] = [];
  let index = 0;

  for (const rule of CORRIDOR_RULES) {
    let cursor = rule.startKm;
    while (cursor < rule.endKm) {
      const next = Math.min(rule.endKm, cursor + 2);
      const startCoord = interpolateNh65Coord(cursor);
      const midCoord = interpolateNh65Coord((cursor + next) / 2);
      const endCoord = interpolateNh65Coord(next);

      segments.push({
        segment_id: `demo-seg-${index + 1}`,
        index,
        start_km: cursor,
        end_km: next,
        visibility_m: rule.visibilityM,
        level: rule.level,
        advisory_speed_kmh: rule.advisorySpeedKmh,
        confidence: rule.confidence,
        sources: rule.sources,
        updated_at: DEMO_UPDATED_AT,
        coordinates: [startCoord, midCoord, endCoord],
      });

      index += 1;
      cursor = next;
    }
  }

  return segments;
}

export const DEMO_GEOCODE_PLACES: GeocodeResult[] = [
  { name: 'Vijayawada, Andhra Pradesh, IN', lat: 16.5062, lon: 80.648, country_code: 'IN' },
  { name: 'Hyderabad, Telangana, IN', lat: 17.385, lon: 78.4867, country_code: 'IN' },
  { name: 'Nandigama, NH65, Andhra Pradesh, IN', lat: 16.774, lon: 80.285, country_code: 'IN' },
  { name: 'Kodad, NH65, Telangana, IN', lat: 16.998, lon: 79.96, country_code: 'IN' },
  { name: 'Suryapet, NH65, Telangana, IN', lat: 17.1415, lon: 79.6236, country_code: 'IN' },
];

export const DEMO_ROUTE: RouteSummary = {
  route_id: DEMO_ROUTE_ID,
  from: { lat: 16.5062, lon: 80.648 },
  to: { lat: 17.385, lon: 78.4867 },
  country_code: 'IN',
  distance_km: DEMO_TOTAL_DISTANCE_KM,
  duration_min: 285,
  geometry: NH65_POLYLINE,
};

export const DEMO_SEGMENTS: Segment[] = buildSegments();

const accidentCoord = interpolateNh65Coord(63);
const stoppedCoord = interpolateNh65Coord(64.2);
const fogCoord52 = interpolateNh65Coord(52);
const stoppedVehCoord72 = interpolateNh65Coord(72);
const obstacleCoord85 = interpolateNh65Coord(85);
const animalCoord110 = interpolateNh65Coord(110);

export const DEMO_REPORTS: Report[] = [
  {
    id: 'demo-report-accident-63',
    device_id: 'demo-driver-001',
    type: 'accident',
    lat: accidentCoord[0],
    lon: accidentCoord[1],
    visibility_class: 'very_dense',
    note: 'Multi-vehicle pileup near Jaggayyapeta–Kodad border in very dense fog (<40 m visibility).',
    confirmations: 3,
    confirmed: true,
    verified: true,
    dismissed: false,
    km_marker: 63,
    created_at: DEMO_UPDATED_AT,
  },
  {
    id: 'demo-report-fog-52',
    device_id: 'demo-driver-002',
    type: 'fog',
    lat: fogCoord52[0],
    lon: fogCoord52[1],
    visibility_class: 'dense',
    note: 'Dense fog bank past Nandigama bypass.',
    confirmations: 1,
    confirmed: false,
    verified: false,
    dismissed: false,
    km_marker: 52,
    created_at: DEMO_UPDATED_AT,
  },
  {
    id: 'demo-report-stopped-72',
    device_id: 'demo-driver-003',
    type: 'stopped_vehicle',
    lat: stoppedVehCoord72[0],
    lon: stoppedVehCoord72[1],
    note: 'Truck parked at Kodad service lane entrance.',
    confirmations: 2,
    confirmed: true,
    verified: false,
    dismissed: false,
    km_marker: 72,
    created_at: DEMO_UPDATED_AT,
  },
  {
    id: 'demo-report-obstacle-85',
    device_id: 'demo-driver-004',
    type: 'obstacle',
    lat: obstacleCoord85[0],
    lon: obstacleCoord85[1],
    note: 'Fallen branch on left lane shoulder.',
    confirmations: 1,
    confirmed: false,
    verified: false,
    dismissed: false,
    km_marker: 85,
    created_at: DEMO_UPDATED_AT,
  },
  {
    id: 'demo-report-animal-110',
    device_id: 'demo-driver-005',
    type: 'animal',
    lat: animalCoord110[0],
    lon: animalCoord110[1],
    note: 'Cattle crossing reported earlier (already moved off road).',
    confirmations: 1,
    confirmed: false,
    verified: false,
    dismissed: true,
    km_marker: 110,
    created_at: DEMO_UPDATED_AT,
  },
];

export const DEMO_STOPPED_TRAFFIC: StoppedTraffic[] = [
  {
    id: 'demo-stopped-64',
    route_id: DEMO_ROUTE_ID,
    lat: stoppedCoord[0],
    lon: stoppedCoord[1],
    km_marker: 64.2,
    severity: 'high',
    detected_at: DEMO_UPDATED_AT,
  },
];

function makePoi(
  id: string,
  name: string,
  type: Poi['type'],
  km: number,
  options: {
    off_road?: boolean;
    verified?: boolean;
    trauma_capable?: boolean;
    phone?: string;
    address?: string;
  } = {},
): Poi {
  const [lat, lon] = interpolateNh65Coord(km);
  return {
    id,
    name,
    type,
    lat,
    lon,
    off_road: options.off_road ?? true,
    verified: options.verified ?? true,
    ...(options.trauma_capable !== undefined ? { trauma_capable: options.trauma_capable } : {}),
    ...(options.phone ? { phone: options.phone } : {}),
    km_marker: km,
    distance_km: km,
    address: options.address ?? `NH65 Highway Corridor, km ${km}`,
  };
}

export const DEMO_POIS: Poi[] = [
  // 4 hospitals (2 trauma_capable)
  makePoi('demo-hosp-1', 'Vijayawada Apex Trauma Hospital', 'hospital', 4, {
    trauma_capable: true,
    verified: true,
    phone: '+918662470108',
  }),
  makePoi('demo-hosp-2', 'Nandigama Area Hospital', 'hospital', 49, {
    trauma_capable: false,
    verified: true,
    phone: '+918678275108',
  }),
  makePoi('demo-hosp-3', 'Kodad Highway Emergency & Trauma Centre', 'hospital', 69, {
    trauma_capable: true,
    verified: true,
    phone: '+918683255108',
  }),
  makePoi('demo-hosp-4', 'Suryapet District Hospital', 'hospital', 138, {
    trauma_capable: false,
    verified: true,
    phone: '+918684220108',
  }),
  // 2 clinics
  makePoi('demo-clinic-1', 'Kanchikacherla Primary Care Clinic', 'clinic', 36, { verified: true }),
  makePoi('demo-clinic-2', 'Nakrekal 24x7 Medical Clinic', 'clinic', 176, { verified: true }),
  // 5 fuel stations (all off-road)
  makePoi('demo-fuel-1', 'IOCL Highway Fuel Plaza — Ibrahimpatnam', 'fuel', 19, {
    off_road: true,
    verified: true,
  }),
  makePoi('demo-fuel-2', 'BPCL Truck & Car Plaza — Nandigama', 'fuel', 52, {
    off_road: true,
    verified: true,
  }),
  makePoi('demo-fuel-3', 'HPCL Off-Road Fuel & Washroom — Jaggayyapeta', 'fuel', 59, {
    off_road: true,
    verified: true,
  }),
  makePoi('demo-fuel-4', 'Reliance Highway Fuels — Kodad', 'fuel', 74, {
    off_road: true,
    verified: true,
  }),
  makePoi('demo-fuel-5', 'IOCL Express Fuel Station — Choutuppal', 'fuel', 236, {
    off_road: true,
    verified: true,
  }),
  // 2 rest areas (off_road true; 1 verified, 1 unverified)
  makePoi('demo-rest-1', 'NHAI Highway Wayside Rest Area & Parking — km 56', 'rest_area', 56, {
    off_road: true,
    verified: true,
  }),
  makePoi('demo-rest-2', 'NH65 Roadside Dhaba & Layby Bay — km 67', 'rest_area', 67, {
    off_road: true,
    verified: false,
  }),
  // 2 highway police stations
  makePoi('demo-police-1', 'Nandigama Highway Patrol Outpost', 'police', 50, {
    off_road: true,
    verified: true,
    phone: '100',
  }),
  makePoi('demo-police-2', 'Kodad Highway Police Station', 'police', 71, {
    off_road: true,
    verified: true,
    phone: '+918683255100',
  }),
];

export const DEMO_EMERGENCY_NUMBERS_IN: EmergencyNumbers = {
  general: '112',
  police: '100',
  ambulance: '108',
  fire: '101',
  highway_helpline: '1033',
};

export const DEMO_ADMIN_STATS: AdminStats = {
  reports_24h: DEMO_REPORTS.length,
  confirmed: DEMO_REPORTS.filter((r) => r.confirmed && !r.dismissed).length,
  dismissed: DEMO_REPORTS.filter((r) => r.dismissed).length,
  active_fog_segments: DEMO_SEGMENTS.filter(
    (s) => s.level !== 'none_reported' && s.level !== 'no_data',
  ).length,
  reports_by_type: {
    accident: 1,
    fog: 1,
    stopped_vehicle: 1,
    obstacle: 1,
    animal: 1,
  },
};

export function getDemoSourcesHealth(nowMs = Date.now()): SourceHealthItem[] {
  const minAgo = (m: number) => new Date(nowMs - m * 60_000).toISOString();
  return [
    {
      name: 'Open-Meteo',
      status: 'healthy',
      last_success_at: minAgo(2),
      detail: 'Hourly visibility, dew point, and wind OK',
    },
    {
      name: 'METAR',
      status: 'degraded',
      last_success_at: minAgo(18),
      detail: 'VOBZ airport station timeout; serving cached observation',
    },
    {
      name: 'OSRM',
      status: 'healthy',
      last_success_at: minAgo(1),
      detail: 'Route geometry latency 185 ms',
    },
    {
      name: 'Overpass',
      status: 'healthy',
      last_success_at: minAgo(4),
      detail: 'Hospitals, police, and off-road stops synced',
    },
    {
      name: 'DynamoDB',
      status: 'healthy',
      last_success_at: minAgo(1),
      detail: 'Geohash-5 partition reads/writes nominal',
    },
  ];
}
