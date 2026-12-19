import type { Report } from '@/types/domain';

export type ReportStatus = 'confirmed' | 'unconfirmed' | 'dismissed';
export type SortDirection = 'newest' | 'oldest';

export function getReportStatus(report: Report): ReportStatus {
  if (report.dismissed) {
    return 'dismissed';
  }
  if (report.confirmed || report.verified || report.confirmations >= 2) {
    return 'confirmed';
  }
  return 'unconfirmed';
}

export function filterAndSortReports(
  reports: Report[],
  options: {
    typeFilter: string;
    statusFilter: 'all' | ReportStatus;
    sortOrder: SortDirection;
  },
): Report[] {
  const { typeFilter, statusFilter, sortOrder } = options;

  const filtered = reports.filter((r) => {
    if (typeFilter !== 'all' && r.type !== typeFilter) {
      return false;
    }
    if (statusFilter !== 'all' && getReportStatus(r) !== statusFilter) {
      return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    const tA = Date.parse(a.created_at) || 0;
    const tB = Date.parse(b.created_at) || 0;
    return sortOrder === 'newest' ? tB - tA : tA - tB;
  });
}

const MODERATOR_KEY_SESSION_KEY = 'fogguard:moderator_key';

export function loadModeratorKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.sessionStorage.getItem(MODERATOR_KEY_SESSION_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveModeratorKey(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (!key) {
      window.sessionStorage.removeItem(MODERATOR_KEY_SESSION_KEY);
    } else {
      window.sessionStorage.setItem(MODERATOR_KEY_SESSION_KEY, key);
    }
  } catch {
    // ignore storage errors
  }
}
