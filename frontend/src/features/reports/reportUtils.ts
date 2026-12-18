import { haversineKm } from '@/lib/geo/route';
import type { LatLon, Report } from '@/types/domain';

export const REPORT_TTL_MS = 30 * 60 * 1000;
export const CONFIRM_MAX_DISTANCE_KM = 1.0;
export const MAX_GPS_ACCURACY_M = 200;

export function isReportConfirmed(report: Report): boolean {
  return Boolean(report.confirmed) || report.confirmations >= 2;
}

export function formatExpiryCountdown(
  createdAt: string,
  expiresAt?: string,
  nowMs = Date.now(),
): string {
  const targetMs = expiresAt ? Date.parse(expiresAt) : Date.parse(createdAt) + REPORT_TTL_MS;
  if (Number.isNaN(targetMs)) {
    return 'expiry unknown';
  }
  const remainingMs = targetMs - nowMs;
  if (remainingMs <= 0) {
    return 'expired';
  }
  const remainingMin = Math.ceil(remainingMs / 60_000);
  if (remainingMin <= 1) {
    return 'expires in <1 min';
  }
  return `expires in ${remainingMin} min`;
}

export function canConfirmReport(
  report: Report,
  currentDeviceId: string,
  userPosition: LatLon | null,
  confirmedByMeIds: ReadonlySet<string> = new Set(),
): { allowed: boolean; distanceKm: number | null; reason?: string } {
  if (report.dismissed) {
    return { allowed: false, distanceKm: null, reason: 'Dismissed' };
  }
  if (report.device_id === currentDeviceId) {
    return { allowed: false, distanceKm: null, reason: 'Created by this device' };
  }
  if (confirmedByMeIds.has(report.id)) {
    return { allowed: false, distanceKm: null, reason: 'Already confirmed by you' };
  }
  if (!userPosition) {
    return { allowed: false, distanceKm: null, reason: 'GPS location needed to confirm' };
  }
  const distanceKm = haversineKm(userPosition, { lat: report.lat, lon: report.lon });
  if (distanceKm > CONFIRM_MAX_DISTANCE_KM) {
    return {
      allowed: false,
      distanceKm,
      reason: `Move within 1 km to confirm (${distanceKm.toFixed(1)} km away)`,
    };
  }
  return { allowed: true, distanceKm };
}

export function checkGpsAccuracyForReport(userPosition: { accuracy_m?: number } | null): {
  ok: boolean;
  reason?: string;
} {
  if (!userPosition) {
    return {
      ok: false,
      reason: 'Waiting for GPS location. Enable location services to submit a report.',
    };
  }
  if (
    typeof userPosition.accuracy_m === 'number' &&
    !Number.isNaN(userPosition.accuracy_m) &&
    userPosition.accuracy_m > MAX_GPS_ACCURACY_M
  ) {
    return {
      ok: false,
      reason: `GPS accuracy is ${Math.round(userPosition.accuracy_m)} m (must be ≤ ${MAX_GPS_ACCURACY_M} m). Move to an open area or wait for a stronger GPS fix.`,
    };
  }
  return { ok: true };
}
