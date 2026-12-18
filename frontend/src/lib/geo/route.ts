import type { LatLon } from '@/types/domain';

const EARTH_RADIUS_KM = 6371.0088;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export type CoordLike = LatLon | [number, number];

function toTuple(coord: CoordLike): [number, number] {
  return Array.isArray(coord) ? coord : [coord.lat, coord.lon];
}

export function haversineKm(a: CoordLike, b: CoordLike): number {
  const [lat1, lon1] = toTuple(a);
  const [lat2, lon2] = toTuple(b);

  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h = sinDLat * sinDLat + Math.cos(phi1) * Math.cos(phi2) * sinDLon * sinDLon;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function bearingDeg(a: CoordLike, b: CoordLike): number {
  const [lat1, lon1] = toTuple(a);
  const [lat2, lon2] = toTuple(b);

  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;

  const y = Math.sin(dLon) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return (Math.atan2(y, x) * RAD_TO_DEG + 360) % 360;
}

export interface RouteIndex {
  points: [number, number][];
  cumulativeKm: number[];
  legKm: number[];
  totalKm: number;
}

export function buildRouteIndex(geometry: [number, number][]): RouteIndex {
  if (geometry.length === 0) {
    return { points: [], cumulativeKm: [], legKm: [], totalKm: 0 };
  }
  const cumulativeKm: number[] = [0];
  const legKm: number[] = [];
  let running = 0;

  for (let i = 0; i < geometry.length - 1; i += 1) {
    const dist = haversineKm(geometry[i], geometry[i + 1]);
    legKm.push(dist);
    running += dist;
    cumulativeKm.push(running);
  }

  return {
    points: geometry,
    cumulativeKm,
    legKm,
    totalKm: running,
  };
}

function projectLocalKm(origin: [number, number], point: [number, number]): [number, number] {
  const meanLatRad = ((origin[0] + point[0]) / 2) * DEG_TO_RAD;
  const kmPerDegLat = 110.574;
  const kmPerDegLon = 111.32 * Math.cos(meanLatRad);
  return [(point[1] - origin[1]) * kmPerDegLon, (point[0] - origin[0]) * kmPerDegLat];
}

export interface SnapResult {
  distanceAlongKm: number;
  lateralOffsetKm: number;
  snappedPoint: LatLon;
  headingDeg: number;
  segmentIndex: number;
  side: 'LEFT' | 'RIGHT' | 'ON_ROUTE';
}

export function snapToRoute(pos: CoordLike, geometry: [number, number][]): SnapResult {
  if (geometry.length === 0) {
    const [lat, lon] = toTuple(pos);
    return {
      distanceAlongKm: 0,
      lateralOffsetKm: 0,
      snappedPoint: { lat, lon },
      headingDeg: 0,
      segmentIndex: 0,
      side: 'ON_ROUTE',
    };
  }

  const [pLat, pLon] = toTuple(pos);
  if (geometry.length === 1) {
    const [gLat, gLon] = geometry[0];
    return {
      distanceAlongKm: 0,
      lateralOffsetKm: haversineKm([pLat, pLon], [gLat, gLon]),
      snappedPoint: { lat: gLat, lon: gLon },
      headingDeg: 0,
      segmentIndex: 0,
      side: 'ON_ROUTE',
    };
  }

  const index = buildRouteIndex(geometry);
  let bestDistKm = Infinity;
  let bestResult: SnapResult | null = null;

  for (let i = 0; i < geometry.length - 1; i += 1) {
    const a = geometry[i];
    const b = geometry[i + 1];
    const [abX, abY] = projectLocalKm(a, b);
    const [apX, apY] = projectLocalKm(a, [pLat, pLon]);
    const abLenSq = abX * abX + abY * abY;
    const t = abLenSq > 0 ? Math.max(0, Math.min(1, (apX * abX + apY * abY) / abLenSq)) : 0;

    const projLat = a[0] + (b[0] - a[0]) * t;
    const projLon = a[1] + (b[1] - a[1]) * t;
    const lateralOffsetKm = haversineKm([pLat, pLon], [projLat, projLon]);

    if (lateralOffsetKm < bestDistKm) {
      bestDistKm = lateralOffsetKm;
      const cross = abX * apY - abY * apX;
      const side: 'LEFT' | 'RIGHT' | 'ON_ROUTE' =
        lateralOffsetKm < 0.01 ? 'ON_ROUTE' : cross > 0 ? 'LEFT' : 'RIGHT';

      bestResult = {
        distanceAlongKm: index.cumulativeKm[i] + index.legKm[i] * t,
        lateralOffsetKm,
        snappedPoint: { lat: projLat, lon: projLon },
        headingDeg: bearingDeg(a, b),
        segmentIndex: i,
        side,
      };
    }
  }

  return bestResult!;
}

export function interpolateAlongRoute(
  geometry: [number, number][],
  distanceKm: number,
): { lat: number; lon: number; headingDeg: number; totalKm: number } {
  const index = buildRouteIndex(geometry);
  if (geometry.length === 0) {
    return { lat: 0, lon: 0, headingDeg: 0, totalKm: 0 };
  }
  if (geometry.length === 1 || index.totalKm === 0) {
    return { lat: geometry[0][0], lon: geometry[0][1], headingDeg: 0, totalKm: 0 };
  }

  const clamped = Math.max(0, Math.min(index.totalKm, distanceKm));
  for (let i = 0; i < geometry.length - 1; i += 1) {
    const startKm = index.cumulativeKm[i];
    const endKm = index.cumulativeKm[i + 1];
    if (clamped <= endKm || i === geometry.length - 2) {
      const leg = index.legKm[i] || 1;
      const ratio = Math.max(0, Math.min(1, (clamped - startKm) / leg));
      const a = geometry[i];
      const b = geometry[i + 1];
      return {
        lat: a[0] + (b[0] - a[0]) * ratio,
        lon: a[1] + (b[1] - a[1]) * ratio,
        headingDeg: bearingDeg(a, b),
        totalKm: index.totalKm,
      };
    }
  }

  const last = geometry[geometry.length - 1];
  const prev = geometry[geometry.length - 2];
  return {
    lat: last[0],
    lon: last[1],
    headingDeg: bearingDeg(prev, last),
    totalKm: index.totalKm,
  };
}

export function computeAdvisorySpeedKmh(visibilityM: number | null): number | null {
  if (visibilityM === null || visibilityM >= 500) {
    return null;
  }
  if (visibilityM < 50) {
    return 25;
  }
  if (visibilityM < 100) {
    return 35;
  }
  if (visibilityM < 200) {
    return 60;
  }
  return 80;
}
