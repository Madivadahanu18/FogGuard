export const REPORT_RATE_LIMIT_MAX = 5;
export const REPORT_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;

export interface RateLimitStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const browserStorage: RateLimitStorage = {
  getItem(key) {
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // ignore storage quota errors
    }
  },
};

export function createMemoryRateLimitStorage(): RateLimitStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

function storageKey(deviceId: string): string {
  return `fogguard:report_rate:${deviceId}`;
}

export function getRecentReportTimestamps(
  deviceId: string,
  nowMs = Date.now(),
  storage: RateLimitStorage = browserStorage,
): number[] {
  const raw = storage.getItem(storageKey(deviceId));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cutoff = nowMs - REPORT_RATE_LIMIT_WINDOW_MS;
    return parsed
      .filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n > cutoff)
      .sort((a, b) => a - b);
  } catch {
    return [];
  }
}

export function checkReportRateLimit(
  deviceId: string,
  nowMs = Date.now(),
  storage: RateLimitStorage = browserStorage,
): { allowed: boolean; remaining: number; retryAfterMin: number; message?: string } {
  const recent = getRecentReportTimestamps(deviceId, nowMs, storage);
  const remaining = Math.max(0, REPORT_RATE_LIMIT_MAX - recent.length);

  if (recent.length >= REPORT_RATE_LIMIT_MAX) {
    const oldest = recent[0];
    const retryAfterMs = Math.max(1000, oldest + REPORT_RATE_LIMIT_WINDOW_MS - nowMs);
    const retryAfterMin = Math.ceil(retryAfterMs / 60_000);
    return {
      allowed: false,
      remaining: 0,
      retryAfterMin,
      message: `Report limit reached (max ${REPORT_RATE_LIMIT_MAX} reports per 10 minutes). Please wait ~${retryAfterMin} min before sending another.`,
    };
  }

  return { allowed: true, remaining, retryAfterMin: 0 };
}

export function recordReportTimestamp(
  deviceId: string,
  nowMs = Date.now(),
  storage: RateLimitStorage = browserStorage,
): number[] {
  const recent = getRecentReportTimestamps(deviceId, nowMs, storage);
  const updated = [...recent, nowMs];
  storage.setItem(storageKey(deviceId), JSON.stringify(updated));
  return updated;
}
