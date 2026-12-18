import type { EmergencyContact } from '@/features/sos/emergencyContacts';
import type { LatLon } from '@/types/domain';

export function formatTimeHHMM(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function buildSosSmsBody(
  position: (LatLon & { accuracy_m?: number }) | null,
  date = new Date(),
): string {
  const timeStr = formatTimeHHMM(date);
  if (!position) {
    return `FogGuard SOS: I need help. My location is currently unavailable (time ${timeStr}).`;
  }
  const lat = position.lat.toFixed(5);
  const lon = position.lon.toFixed(5);
  const acc =
    typeof position.accuracy_m === 'number' && !Number.isNaN(position.accuracy_m)
      ? Math.round(position.accuracy_m)
      : 'unknown';
  return `FogGuard SOS: I need help. My location: https://maps.google.com/?q=${lat},${lon} (accuracy ${acc} m, time ${timeStr})`;
}

export function buildSosSmsUrl(
  contacts: EmergencyContact[],
  position: (LatLon & { accuracy_m?: number }) | null,
  date = new Date(),
): string {
  const phones = contacts.map((c) => c.phone.replace(/[^\d+]/g, '')).filter((p) => p.length > 0);
  const body = encodeURIComponent(buildSosSmsBody(position, date));
  return `sms:${phones.join(',')}?body=${body}`;
}

export function formatUpdatedSecAgo(
  updatedAt: string | null | undefined,
  nowMs = Date.now(),
): string {
  if (!updatedAt) return 'updated time unknown';
  const ts = Date.parse(updatedAt);
  if (Number.isNaN(ts)) return 'updated time unknown';
  const sec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (sec < 60) {
    return `updated ${sec} sec ago`;
  }
  const min = Math.floor(sec / 60);
  const remSec = sec % 60;
  return `updated ${min} min ${remSec} sec ago`;
}
