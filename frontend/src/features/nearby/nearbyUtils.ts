import { haversineKm, snapToRoute } from '@/lib/geo/route';
import type { LatLon, Poi, RouteSummary } from '@/types/domain';

export type NearbyTab = 'medical' | 'stops' | 'police';

export interface EnrichedPoi {
  poi: Poi;
  distanceKm: number;
  side: 'LEFT' | 'RIGHT' | 'ON_ROUTE' | null;
  categoryLabel: string;
  navigateUrl: string;
  telUrl: string | null;
}

export function buildNavigateUrl(lat: number, lon: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;
}

export function buildTelUrl(phone?: string): string | null {
  if (!phone) return null;
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned.length > 0 ? `tel:${cleaned}` : null;
}

export function formatPoiDistance(distanceKm: number): string {
  if (distanceKm < 1) {
    const meters = Math.max(50, Math.round((distanceKm * 1000) / 50) * 50);
    return `${meters} m`;
  }
  return `${distanceKm.toFixed(1)} km`;
}

export function detectCountryCode(route: RouteSummary | null): string {
  if (route?.country_code && route.country_code.trim().length === 2) {
    return route.country_code.trim().toUpperCase();
  }
  return 'IN';
}

function getCategoryLabel(poi: Poi): string {
  if (poi.type === 'hospital') {
    return poi.trauma_capable ? 'Trauma care' : 'Hospital';
  }
  if (poi.type === 'clinic') {
    return 'Clinic — minor care';
  }
  if (poi.type === 'fuel') {
    return 'Off-road fuel station';
  }
  if (poi.type === 'rest_area') {
    return 'Off-road rest area';
  }
  if (poi.type === 'services') {
    return 'Highway service plaza';
  }
  return 'Police';
}

function medicalSortRank(poi: Poi): number {
  if (poi.type === 'hospital' && poi.trauma_capable) return 0;
  if (poi.type === 'hospital') return 1;
  return 2;
}

export interface FilterPoisOptions {
  tab: NearbyTab;
  userPosition: LatLon | null;
  routeGeometry?: [number, number][];
  corridorKm?: number;
  onlyAhead?: boolean;
}

export function enrichAndFilterPois(pois: Poi[], options: FilterPoisOptions): EnrichedPoi[] {
  const { tab, userPosition, routeGeometry, corridorKm = 5, onlyAhead = false } = options;

  const hasRoute = Boolean(routeGeometry && routeGeometry.length >= 2);
  const egoKm =
    hasRoute && routeGeometry && userPosition
      ? snapToRoute(userPosition, routeGeometry).distanceAlongKm
      : 0;

  const matching = pois.filter((poi) => {
    if (tab === 'medical') {
      return poi.type === 'hospital' || poi.type === 'clinic';
    }
    if (tab === 'stops') {
      return (
        poi.off_road === true &&
        (poi.type === 'fuel' || poi.type === 'rest_area' || poi.type === 'services')
      );
    }
    return poi.type === 'police';
  });

  const enriched: EnrichedPoi[] = [];

  for (const poi of matching) {
    let distanceKm = poi.distance_km ?? 0;
    let side: 'LEFT' | 'RIGHT' | 'ON_ROUTE' | null = null;

    if (hasRoute && routeGeometry) {
      const snap = snapToRoute({ lat: poi.lat, lon: poi.lon }, routeGeometry);
      if (snap.lateralOffsetKm > corridorKm) {
        continue;
      }
      const deltaKm = snap.distanceAlongKm - egoKm;
      if (onlyAhead && deltaKm < -0.5) {
        continue;
      }
      distanceKm = Math.max(0, Math.abs(deltaKm));
      side = snap.side;
    } else if (userPosition) {
      distanceKm = haversineKm(userPosition, { lat: poi.lat, lon: poi.lon });
    }

    enriched.push({
      poi,
      distanceKm,
      side,
      categoryLabel: getCategoryLabel(poi),
      navigateUrl: buildNavigateUrl(poi.lat, poi.lon),
      telUrl: buildTelUrl(poi.phone),
    });
  }

  enriched.sort((a, b) => {
    if (tab === 'medical') {
      const rankDiff = medicalSortRank(a.poi) - medicalSortRank(b.poi);
      if (rankDiff !== 0) return rankDiff;
    }
    return a.distanceKm - b.distanceKm;
  });

  return enriched;
}
