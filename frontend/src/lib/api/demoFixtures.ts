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
  StoppedTraffic,
} from '@/types/domain';

export const DEMO_ROUTE_ID = 'demo-nh65-vja-hyd';
export const DEMO_TOTAL_DISTANCE_KM = 275;
export const DEMO_UPDATED_AT = '2026-12-18T03:45:00.000Z';

interface Waypoint {
  km: number;
  lat: number;
  lon: number;
}

const NH65_WAYPOINTS: Waypoint[] = [
  { km: 0, lat: 16.5062, lon: 80.648 }, // Vijayawada
  { km: 18, lat: 16.588, lon: 80.525 }, // Ibrahimpatnam
  { km: 35, lat: 16.678, lon: 80.382 }, // Kanchikacherla
  { km: 48, lat: 16.774, lon: 80.285 }, // Nandigama
  { km: 60, lat: 16.892, lon: 80.098 }, // Jaggayyapeta
  { km: 66, lat: 16.955, lon: 80.025 }, // Kodad east
  { km: 90, lat: 17.001, lon: 79.88 }, // Kodad -> Suryapet
  { km: 138, lat: 17.1415, lon: 79.6236 }, // Suryapet
  { km: 176, lat: 17.167, lon: 79.429 }, // Nakrekal
  { km: 206, lat: 17.224, lon: 79.131 }, // Chityal
  { km: 235, lat: 17.2515, lon: 78.898 }, // Choutuppal
  { km: 260, lat: 17.333, lon: 78.582 }, // Hayathnagar / LB Nagar
  { km: 275, lat: 17.385, lon: 78.4867 }, // Hyderabad
];

export function interpolateNh65Coord(km: number): [number, number] {
  const clamped = Math.max(0, Math.min(DEMO_TOTAL_DISTANCE_KM, km));
  for (let i = 0; i < NH65_WAYPOINTS.length - 1; i += 1) {
    const a = NH65_WAYPOINTS[i];
    const b = NH65_WAYPOINTS[i + 1];
    if (clamped >= a.km && clamped <= b.km) {
      const span = b.km - a.km || 1;
      const ratio = (clamped - a.km) / span;
      return [
        Number((a.lat + (b.lat - a.lat) * ratio).toFixed(5)),
        Number((a.lon + (b.lon - a.lon) * ratio).toFixed(5)),
      ];
    }
  }
  const last = NH65_WAYPOINTS[NH65_WAYPOINTS.length - 1];
  return [last.lat, last.lon];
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
  distance_km: DEMO_TOTAL_DISTANCE_KM,
  duration_min: 285,
  geometry: NH65_WAYPOINTS.map((w) => [w.lat, w.lon]),
};

export const DEMO_SEGMENTS: Segment[] = buildSegments();

const accidentCoord = interpolateNh65Coord(63);
const stoppedCoord = interpolateNh65Coord(64.2);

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
    dismissed: false,
    km_marker: 63,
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
  }),
  makePoi('demo-hosp-2', 'Nandigama Area Hospital', 'hospital', 49, {
    trauma_capable: false,
    verified: true,
  }),
  makePoi('demo-hosp-3', 'Kodad Highway Emergency & Trauma Centre', 'hospital', 69, {
    trauma_capable: true,
    verified: true,
  }),
  makePoi('demo-hosp-4', 'Suryapet District Hospital', 'hospital', 138, {
    trauma_capable: false,
    verified: true,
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
];

export const DEMO_EMERGENCY_NUMBERS_IN: EmergencyNumbers = {
  general: '112',
  police: '100',
  ambulance: '108',
  fire: '101',
  highway_helpline: '1033',
};

export const DEMO_ADMIN_STATS: AdminStats = {
  reports_24h: 1,
  confirmed: 1,
  dismissed: 0,
  active_fog_segments: DEMO_SEGMENTS.filter(
    (s) => s.level !== 'none_reported' && s.level !== 'no_data',
  ).length,
};
