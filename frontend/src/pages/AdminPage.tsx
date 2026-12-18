import { useCallback, useEffect, useState } from 'react';
import { KeyRound, RefreshCw, Sliders } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ApiErrorBanner } from '@/components/ApiErrorBanner';
import { DataAge } from '@/components/DataAge';
import { AdminKpiCards } from '@/features/admin/AdminKpiCards';
import { AdminMap } from '@/features/admin/AdminMap';
import { AdminReportsTable } from '@/features/admin/AdminReportsTable';
import { loadModeratorKey, saveModeratorKey } from '@/features/admin/adminUtils';
import { SourcesHealthPanel } from '@/features/admin/SourcesHealthPanel';
import { ServerError, useProvider } from '@/lib/api';
import { useAppStore, useToastStore } from '@/store';
import type { AdminStats, Report, SourceHealthItem } from '@/types/domain';

export function AdminPage() {
  const provider = useProvider();
  const mode = useAppStore((s) => s.mode);
  const pushToast = useToastStore((s) => s.pushToast);

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [sources, setSources] = useState<SourceHealthItem[]>([]);
  const [meta, setMeta] = useState<{ fetchedAt: string | null; stale: boolean }>({
    fetchedAt: null,
    stale: false,
  });
  const [moderatorKey, setModeratorKey] = useState(() => loadModeratorKey());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    try {
      setLoadError(null);
      const [statsRes, reportsRes, healthRes] = await Promise.all([
        provider.getAdminStats(),
        provider.getReports({ min_lat: -90, min_lon: -180, max_lat: 90, max_lon: 180 }),
        provider.getSourcesHealth(),
      ]);
      setStats(statsRes.data);
      setReports(reportsRes.data);
      setSources(healthRes.data);
      setMeta({
        fetchedAt: statsRes.fetched_at,
        stale: statsRes.stale || reportsRes.stale || healthRes.stale,
      });
    } catch {
      if (mode === 'live') {
        setLoadError('Unable to load admin stats and sources health.');
      }
    } finally {
      setLoading(false);
    }
  }, [mode, provider]);

  useEffect(() => {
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
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            Corridor Moderation &amp; Health
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-300">
            <DataAge fetchedAt={meta.fetchedAt} stale={meta.stale} />
            <span>· Auto-refreshes every 30 s · No user accounts</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5">
            <KeyRound className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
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
              className="w-44 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-slate-100 hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>

          <Link
            to="/admin/camera-test"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-400/60 bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
          >
            <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Camera Calibration</span>
          </Link>
        </div>
      </header>

      {loadError ? (
        <ApiErrorBanner message={loadError} onRetry={() => void loadDashboard()} />
      ) : null}

      {authError ? (
        <div
          role="alert"
          data-testid="admin-auth-error"
          className="rounded-2xl border border-red-500 bg-red-950/75 px-4 py-3 text-sm font-semibold text-red-100"
        >
          {authError}
        </div>
      ) : null}

      {loading && !stats ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-300">
          Loading moderation dashboard…
        </div>
      ) : (
        <>
          <AdminKpiCards stats={stats} />

          <div className="grid gap-5 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <AdminMap reports={reports} />
            </div>
            <div className="lg:col-span-4">
              <SourcesHealthPanel sources={sources} />
            </div>
          </div>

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
