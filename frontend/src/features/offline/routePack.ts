import { get, set } from 'idb-keyval';
import { snapToRoute } from '@/lib/geo/route';
import type { EmergencyNumbers, Poi, Report, RouteSummary, Segment } from '@/types/domain';

export interface RoutePack {
  route: RouteSummary;
  segments: Segment[];
  segments_fetched_at: string;
  pois: Poi[];
  emergencyNumbers: EmergencyNumbers;
  reports: Report[];
  saved_at: string;
  sizeBytes: number;
}

export interface RoutePackStorage {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
}

const idbPackStorage: RoutePackStorage = {
  get: <T>(key: string) => get<T>(key),
  set: <T>(key: string, value: T) => set(key, value),
};

export function createMemoryPackStorage(): RoutePackStorage {
  const map = new Map<string, unknown>();
  return {
    async get<T>(key: string) {
      return map.get(key) as T | undefined;
    },
    async set<T>(key: string, value: T) {
      map.set(key, value);
    },
  };
}

const ROUTE_PACK_KEY = 'fogguard:route_pack_v1';

export function filterPoisWithinCorridor(
  pois: Poi[],
  geometry: [number, number][] | undefined,
  corridorKm = 5,
): Poi[] {
  if (!geometry || geometry.length < 2) {
    return pois;
  }
  return pois.filter((poi) => {
    const snap = snapToRoute({ lat: poi.lat, lon: poi.lon }, geometry);
    return snap.lateralOffsetKm <= corridorKm;
  });
}

export async function saveRoutePack(
  input: Omit<RoutePack, 'saved_at' | 'sizeBytes' | 'pois'> & {
    pois: Poi[];
    saved_at?: string;
  },
  storage: RoutePackStorage = idbPackStorage,
): Promise<RoutePack> {
  const filteredPois = filterPoisWithinCorridor(input.pois, input.route.geometry, 5);
  const savedAt = input.saved_at ?? new Date().toISOString();
  const basePack: Omit<RoutePack, 'sizeBytes'> = {
    route: input.route,
    segments: input.segments,
    segments_fetched_at: input.segments_fetched_at,
    pois: filteredPois,
    emergencyNumbers: input.emergencyNumbers,
    reports: input.reports,
    saved_at: savedAt,
  };
  const byteSize = new TextEncoder().encode(JSON.stringify(basePack)).length;
  const pack: RoutePack = {
    ...basePack,
    sizeBytes: byteSize,
  };
  await storage.set(ROUTE_PACK_KEY, pack);
  return pack;
}

export async function loadRoutePack(
  storage: RoutePackStorage = idbPackStorage,
): Promise<RoutePack | undefined> {
  try {
    return await storage.get<RoutePack>(ROUTE_PACK_KEY);
  } catch {
    return undefined;
  }
}

export function formatPackBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.max(1, Math.round(kb))} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function formatSavedTime(savedAtIso: string): string {
  const date = new Date(savedAtIso);
  if (Number.isNaN(date.getTime())) {
    return 'unknown time';
  }
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}
