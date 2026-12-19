import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyRound, RefreshCw, Sliders } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ApiErrorBanner } from '@/components/ApiErrorBanner';
import { DataAge } from '@/components/DataAge';
import { AdminKpiCards } from '@/features/admin/AdminKpiCards';
import { AdminMap } from '@/features/admin/AdminMap';
import { AdminReportsTable } from '@/features/admin/AdminReportsTable';
import { loadModeratorKey, saveModeratorKey } from '@/features/admin/adminUtils';
import { ServerError, useProvider } from '@/lib/api';
import { DEMO_ROUTE_ID } from '@/lib/api/demoFixtures';
import { useAppStore, useToastStore } from '@/store';
import type { AdminStats, Report, Segment } from '@/types/domain';

export function AdminPage() {
  const provider = useProvider();
  const mode = useAppStore((s) => s.mode);
  const storeSegments = useAppStore((s) => s.segments);
  const pushToast = useToastStore((s) => s.pushToast);

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [corridorSegments, setCorridorSegments] = useState<Segment[]>([]);
  const [meta, setMeta] = useState<{ fetchedAt: string | null; stale: boolean }>({
    fetchedAt: null,
    stale: false,
  });
  const [moderatorKey, setModeratorKey] = useState(() => loadModeratorKey());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<{ message: string; detail?: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const requestSeqRef = useRef(0);
  const prevModeRef = useRef(mode);

  const loadDashboard = useCallback(
    async (options: { isManualRefresh?: boolean } = {}) => {
      const requestId = ++requestSeqRef.current;
      if (options.isManualRefresh) {
        setRefreshing(true);
      }

      try {
        setLoadError(null);
        const [statsRes, reportsRes, demoSegmentsRes] = await Promise.all([
          provider.getAdminStats(),
          provider.getReports({ min_lat: -90, min_lon: -180, max_lat: 90, max_lon: 180 }),
          mode === 'demo' ? provider.getRouteSegments(DEMO_ROUTE_ID) : Promise.resolve(null),
        ]);

        if (requestId !== requestSeqRef.current) {
          return;
        }

        setStats(statsRes.data);
        setReports(reportsRes.data);
        setCorridorSegments(demoSegmentsRes ? demoSegmentsRes.data : storeSegments);
        setMeta({
          fetchedAt: statsRes.fetched_at,
          stale: statsRes.stale || reportsRes.stale || Boolean(demoSegmentsRes?.stale),
        });
      } catch (err) {
        if (requestId !== requestSeqRef.current) {
          return;
        }
        if (mode === 'live') {
          const detail =
            err instanceof ServerError
              ? `Backend returned ${err.message} and no cached response is available.`
              : undefined;
          setLoadError({
            message: 'Unable to load admin stats and reports.',
            detail,
          });
        } else {
          setLoadError({
            message: 'Unable to load demo dashboard data.',
            detail: err instanceof Error ? err.message : 'Unexpected demo data error.',
          });
        }
      } finally {
        if (requestId === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [mode, provider, storeSegments],
  );

  useEffect(() => {
    if (prevModeRef.current !== mode) {
      prevModeRef.current = mode;
      setStats(null);
      setReports([]);
      setCorridorSegments([]);
      setMeta({ fetchedAt: null, stale: false });
      setLoadError(null);
      setAuthError(null);
      setLoading(true);
    }

    void loadDashboard();
    const interval = window.setInterval(() => {
      void loadDashboard();
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [loadDashboard, mode]);

  const handleModeratorKeyChange = (value: string) => {
    setModeratorKey(value);
    saveModeratorKey(value);
    if (authError) setAuthError(null);
  };

  const handleVerify = async (reportId: string) => {
    setBusyId(reportId);
    setAuthError(null);
    try {
      const updated = await provider.verifyReport(reportId, moderatorKey || undefined);
      setReports((prev) => prev.map((r) => (r.id === reportId ? updated : r)));
      const nextStats = await provider.getAdminStats();
      setStats(nextStats.data);
      setMeta((prev) => ({ ...prev, fetchedAt: nextStats.fetched_at }));
      pushToast({ title: 'Report verified', variant: 'success' });
    } catch (err) {
      if (err instanceof ServerError && (err.status === 401 || err.status === 403)) {
        setAuthError(
          `Backend rejected moderator action (${err.status}). Enter a valid Moderator key for X-Admin-Key.`,
        );
      } else {
        pushToast({
          title: 'Verify failed',
          description: err instanceof Error ? err.message : 'Unable to verify report.',
          variant: 'error',
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDismiss = async (reportId: string) => {
    setBusyId(reportId);
    setAuthError(null);
    try {
      const updated = await provider.dismissReport(reportId, moderatorKey || undefined);
      setReports((prev) => prev.map((r) => (r.id === reportId ? updated : r)));
      const nextStats = await provider.getAdminStats();
      setStats(nextStats.data);
      setMeta((prev) => ({ ...prev, fetchedAt: nextStats.fetched_at }));
      pushToast({ title: 'Report dismissed', variant: 'info' });
    } catch (err) {
      if (err instanceof ServerError && (err.status === 401 || err.status === 403)) {
        setAuthError(
          `Backend rejected moderator action (${err.status}). Enter a valid Moderator key for X-Admin-Key.`,
        );
      } else {
        pushToast({
          title: 'Dismiss failed',
          description: err instanceof Error ? err.message : 'Unable to dismiss report.',
          variant: 'error',
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-5" data-testid="admin-page">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-leaf/70 bg-card p-4 shadow-sm sm:p-5">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-pine">
            Corridor Moderation &amp; Health
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted">
            <DataAge fetchedAt={meta.fetchedAt} stale={meta.stale} />
            {mode === 'demo' ? (
              <span
                data-testid="admin-demo-label"
                className="rounded-full border border-amber-600 bg-yellow-400 px-2.5 py-0.5 font-extrabold text-black"
              >
                Sample Demo Data (simulated)
              </span>
            ) : null}
            <span>· Auto-refreshes every 30 s · No user accounts</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-moss/60 bg-canvas px-3 py-1.5">
            <KeyRound className="h-4 w-4 shrink-0 text-pine" aria-hidden="true" />
            <label htmlFor="moderator-key-input" className="sr-only">
              Moderator key (sessionStorage only)
            </label>
            <input
              id="moderator-key-input"
              type="password"
              value={moderatorKey}
              onChange={(e) => handleModeratorKeyChange(e.target.value)}
              placeholder="Moderator key (optional)"
              data-testid="moderator-key-input"
              className="w-44 bg-transparent text-xs text-ink placeholder:text-muted focus:outline-none"
            />
          </div>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadDashboard({ isManualRefresh: true })}
            data-testid="admin-refresh-btn"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-pine/40 bg-canvas px-3 py-1.5 text-xs font-bold text-pine transition-colors hover:bg-leaf/50 disabled:opacity-60"
          >
            <RefreshCw
              className={refreshing ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'}
              aria-hidden="true"
            />
            <span>{refreshing ? 'Refreshing…' : 'Refresh'}</span>
          </button>

          <Link
            to="/admin/camera-test"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-pine/40 bg-canvas px-3 py-1.5 text-xs font-bold text-pine transition-colors hover:bg-leaf/50"
          >
            <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Camera Calibration</span>
          </Link>
        </div>
      </header>

      {loadError ? (
        <ApiErrorBanner
          message={loadError.message}
          detail={loadError.detail}
          onRetry={() => void loadDashboard({ isManualRefresh: true })}
        />
      ) : null}

      {authError ? (
        <div
          role="alert"
          data-testid="admin-auth-error"
          className="rounded-xl border-2 border-red-700 bg-red-700 px-4 py-3 text-sm font-semibold text-white"
        >
          {authError}
        </div>
      ) : null}

      {loading && !stats ? (
        <div className="rounded-xl border border-leaf/70 bg-card p-8 text-center text-sm text-muted shadow-sm">
          Loading moderation dashboard…
        </div>
      ) : (
        <>
          <AdminKpiCards stats={stats} />

          <AdminMap reports={reports} segments={corridorSegments} />

          <AdminReportsTable
            reports={reports}
            busyId={busyId}
            onVerify={handleVerify}
            onDismiss={handleDismiss}
          />
        </>
      )}
    </div>
  );
}
