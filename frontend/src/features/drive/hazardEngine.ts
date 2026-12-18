import { computeAdvisorySpeedKmh, snapToRoute } from '@/lib/geo/route';
import type {
  ConfidenceLevel,
  EmergencyNumbers,
  FogLevel,
  Poi,
  Report,
  Segment,
  StoppedTraffic,
} from '@/types/domain';

export type HazardKind = 'stopped_traffic' | 'incident' | 'fog_zone';

export interface ActiveHazard {
  id: string;
  kind: HazardKind;
  fogLevel?: FogLevel;
  incidentType?: string;
  title: string;
  distanceAheadKm: number;
  visibilityM: number | null;
  advisorySpeedKmh: number | null;
  confidence: ConfidenceLevel;
  updatedAt: string;
  confirmations?: number;
  isCurrentZone: boolean;
}

export interface NearbyStopSuggestion {
  poi: Poi;
  distanceAheadKm: number;
  side: 'LEFT' | 'RIGHT' | 'ON_ROUTE';
}

export interface TraumaCareSuggestion {
  poi: Poi;
  distanceKm: number;
  emergencyPhone: string;
}

export interface DriveContext {
  egoKm: number;
  currentSegment: Segment | null;
  primaryHazard: ActiveHazard | null;
  effectiveAdvisorySpeedKmh: number | null;
  nearestOffRoadStop: NearbyStopSuggestion | null;
  nearestTraumaCare: TraumaCareSuggestion | null;
  dataUpdatedAt: string | null;
  dataConfidence: ConfidenceLevel;
  stale: boolean;
}

interface FogZone {
  id: string;
  level: FogLevel;
  startKm: number;
  endKm: number;
  visibilityM: number | null;
  advisorySpeedKmh: number | null;
  confidence: ConfidenceLevel;
  updatedAt: string;
}

const FOG_HAZARD_LEVELS = new Set<FogLevel>(['mist', 'moderate', 'dense', 'very_dense']);
const LOOKAHEAD_KM = 3.0;
const STOPPED_TRAFFIC_PRIORITY_KM = 2.0;

function segmentSpanOnRoute(
  segment: Segment,
  geometry: [number, number][],
): { startKm: number; endKm: number } {
  if (geometry.length >= 2 && segment.coordinates.length >= 1) {
    const first = snapToRoute(segment.coordinates[0], geometry).distanceAlongKm;
    const last = snapToRoute(
      segment.coordinates[segment.coordinates.length - 1],
      geometry,
    ).distanceAlongKm;
    return {
      startKm: Math.min(first, last),
      endKm: Math.max(first, last),
    };
  }
  return {
    startKm: segment.start_km ?? segment.index * 2,
    endKm: segment.end_km ?? (segment.index + 1) * 2,
  };
}

function buildFogZones(segments: Segment[], geometry: [number, number][]): FogZone[] {
  const sorted = [...segments].sort((a, b) => a.index - b.index);
  const zones: FogZone[] = [];

  for (const seg of sorted) {
    const span = segmentSpanOnRoute(seg, geometry);
    const prev = zones[zones.length - 1];
    if (prev && prev.level === seg.level) {
      prev.endKm = Math.max(prev.endKm, span.endKm);
      if (
        seg.visibility_m !== null &&
        (prev.visibilityM === null || seg.visibility_m < prev.visibilityM)
      ) {
        prev.visibilityM = seg.visibility_m;
      }
      const adv = seg.advisory_speed_kmh ?? computeAdvisorySpeedKmh(seg.visibility_m);
      if (adv !== null && (prev.advisorySpeedKmh === null || adv < prev.advisorySpeedKmh)) {
        prev.advisorySpeedKmh = adv;
      }
    } else {
      zones.push({
        id: `fog:${seg.level}:${Math.round(span.startKm * 10)}`,
        level: seg.level,
        startKm: span.startKm,
        endKm: span.endKm,
        visibilityM: seg.visibility_m,
        advisorySpeedKmh: seg.advisory_speed_kmh ?? computeAdvisorySpeedKmh(seg.visibility_m),
        confidence: seg.confidence,
        updatedAt: seg.updated_at,
      });
    }
  }

  return zones;
}

function fogLevelTitle(level: FogLevel): string {
  switch (level) {
    case 'very_dense':
      return 'VERY DENSE FOG';
    case 'dense':
      return 'DENSE FOG';
    case 'moderate':
      return 'MODERATE FOG';
    case 'mist':
      return 'MIST';
    case 'none_reported':
      return 'NO FOG REPORTED';
    case 'no_data':
      return 'NO DATA';
  }
}

export interface EvaluateDriveInput {
  egoKm: number;
  geometry: [number, number][];
  segments: Segment[];
  reports: Report[];
  stoppedTraffic: StoppedTraffic[];
  pois: Poi[];
  emergencyNumbers: EmergencyNumbers | null;
  fetchedAt: string | null;
  stale: boolean;
}

export function evaluateDriveContext(input: EvaluateDriveInput): DriveContext {
  const {
    egoKm,
    geometry,
    segments,
    reports,
    stoppedTraffic,
    pois,
    emergencyNumbers,
    fetchedAt,
    stale,
  } = input;

  const zones = buildFogZones(segments, geometry);
  const currentZone =
    zones.find((z) => egoKm >= z.startKm - 0.05 && egoKm <= z.endKm + 0.05) ?? null;

  let currentSegment: Segment | null = null;
  let bestSegDist = Infinity;
  for (const seg of segments) {
    const span = segmentSpanOnRoute(seg, geometry);
    if (egoKm >= span.startKm - 0.05 && egoKm <= span.endKm + 0.05) {
      currentSegment = seg;
      break;
    }
    const dist = Math.min(Math.abs(egoKm - span.startKm), Math.abs(egoKm - span.endKm));
    if (dist < bestSegDist) {
      bestSegDist = dist;
      currentSegment = seg;
    }
  }

  const upcomingHazards: ActiveHazard[] = [];

  for (const st of stoppedTraffic) {
    const stKm =
      geometry.length >= 2
        ? snapToRoute({ lat: st.lat, lon: st.lon }, geometry).distanceAlongKm
        : (st.km_marker ?? egoKm);
    const deltaKm = stKm - egoKm;
    if (deltaKm >= -0.05 && deltaKm <= LOOKAHEAD_KM) {
      upcomingHazards.push({
        id: `stopped:${st.id}`,
        kind: 'stopped_traffic',
        title: 'TRAFFIC STOPPED',
        distanceAheadKm: Math.max(0, deltaKm),
        visibilityM: currentSegment?.visibility_m ?? null,
        advisorySpeedKmh: 25,
        confidence: 'high',
        updatedAt: st.detected_at,
        isCurrentZone: false,
      });
    }
  }

  for (const report of reports) {
    if (report.dismissed) {
      continue;
    }
    const isConfirmed = Boolean(report.confirmed) || report.confirmations >= 2;
    if (!isConfirmed) {
      continue;
    }
    const repKm =
      geometry.length >= 2
        ? snapToRoute({ lat: report.lat, lon: report.lon }, geometry).distanceAlongKm
        : (report.km_marker ?? egoKm);
    const deltaKm = repKm - egoKm;
    if (deltaKm >= -0.05 && deltaKm <= LOOKAHEAD_KM) {
      upcomingHazards.push({
        id: `report:${report.id}`,
        kind: 'incident',
        incidentType: report.type,
        title: `${report.type.toUpperCase()} REPORTED`,
        distanceAheadKm: Math.max(0, deltaKm),
        visibilityM: currentSegment?.visibility_m ?? null,
        advisorySpeedKmh: computeAdvisorySpeedKmh(currentSegment?.visibility_m ?? null) ?? 40,
        confidence: 'high',
        updatedAt: report.created_at,
        confirmations: report.confirmations,
        isCurrentZone: false,
      });
    }
  }

  for (const zone of zones) {
    if (!FOG_HAZARD_LEVELS.has(zone.level)) {
      continue;
    }
    if (currentZone && zone.id === currentZone.id) {
      continue;
    }
    const deltaKm = zone.startKm - egoKm;
    if (deltaKm > 0 && deltaKm <= LOOKAHEAD_KM) {
      upcomingHazards.push({
        id: zone.id,
        kind: 'fog_zone',
        fogLevel: zone.level,
        title: fogLevelTitle(zone.level),
        distanceAheadKm: deltaKm,
        visibilityM: zone.visibilityM,
        advisorySpeedKmh: zone.advisorySpeedKmh,
        confidence: zone.confidence,
        updatedAt: zone.updatedAt,
        isCurrentZone: false,
      });
    }
  }

  upcomingHazards.sort((a, b) => a.distanceAheadKm - b.distanceAheadKm);

  const urgentStopped = upcomingHazards.find(
    (h) => h.kind === 'stopped_traffic' && h.distanceAheadKm <= STOPPED_TRAFFIC_PRIORITY_KM,
  );

  let primaryHazard: ActiveHazard | null = urgentStopped ?? upcomingHazards[0] ?? null;

  if (!primaryHazard && currentZone && FOG_HAZARD_LEVELS.has(currentZone.level)) {
    primaryHazard = {
      id: currentZone.id,
      kind: 'fog_zone',
      fogLevel: currentZone.level,
      title: fogLevelTitle(currentZone.level),
      distanceAheadKm: 0,
      visibilityM: currentZone.visibilityM,
      advisorySpeedKmh: currentZone.advisorySpeedKmh,
      confidence: currentZone.confidence,
      updatedAt: currentZone.updatedAt,
      isCurrentZone: true,
    };
  }

  const currentAdvisory = currentSegment
    ? (currentSegment.advisory_speed_kmh ?? computeAdvisorySpeedKmh(currentSegment.visibility_m))
    : null;
  const upcomingAdvisory =
    primaryHazard && primaryHazard.distanceAheadKm <= 2.2 ? primaryHazard.advisorySpeedKmh : null;

  let effectiveAdvisorySpeedKmh: number | null = null;
  if (currentAdvisory !== null && upcomingAdvisory !== null) {
    effectiveAdvisorySpeedKmh = Math.min(currentAdvisory, upcomingAdvisory);
  } else {
    effectiveAdvisorySpeedKmh = currentAdvisory ?? upcomingAdvisory;
  }

  const offRoadStops = pois
    .filter(
      (poi) =>
        poi.off_road === true &&
        (poi.type === 'fuel' || poi.type === 'rest_area' || poi.type === 'services'),
    )
    .map((poi) => {
      const snap =
        geometry.length >= 2
          ? snapToRoute({ lat: poi.lat, lon: poi.lon }, geometry)
          : { distanceAlongKm: poi.km_marker ?? egoKm, side: 'LEFT' as const };
      return {
        poi,
        distanceAheadKm: snap.distanceAlongKm - egoKm,
        side: snap.side,
      };
    })
    .filter((item) => item.distanceAheadKm >= 0)
    .sort((a, b) => a.distanceAheadKm - b.distanceAheadKm);

  const hospitals = pois
    .filter((poi) => poi.type === 'hospital')
    .map((poi) => {
      const hospKm =
        geometry.length >= 2
          ? snapToRoute({ lat: poi.lat, lon: poi.lon }, geometry).distanceAlongKm
          : (poi.km_marker ?? egoKm);
      return {
        poi,
        deltaKm: hospKm - egoKm,
        absKm: Math.abs(hospKm - egoKm),
      };
    });

  const preferredTrauma =
    hospitals
      .filter((h) => h.poi.trauma_capable && h.deltaKm >= -1)
      .sort((a, b) => a.absKm - b.absKm)[0] ??
    hospitals.filter((h) => h.poi.trauma_capable).sort((a, b) => a.absKm - b.absKm)[0] ??
    hospitals.sort((a, b) => a.absKm - b.absKm)[0];

  return {
    egoKm,
    currentSegment,
    primaryHazard,
    effectiveAdvisorySpeedKmh,
    nearestOffRoadStop: offRoadStops[0] ?? null,
    nearestTraumaCare: preferredTrauma
      ? {
          poi: preferredTrauma.poi,
          distanceKm: Number(preferredTrauma.absKm.toFixed(1)),
          emergencyPhone: emergencyNumbers?.general ?? '112',
        }
      : null,
    dataUpdatedAt: currentSegment?.updated_at ?? fetchedAt,
    dataConfidence: currentSegment?.confidence ?? 'low',
    stale,
  };
}
