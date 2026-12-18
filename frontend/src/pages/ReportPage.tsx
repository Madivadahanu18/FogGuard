import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, Camera, Clock, MapPin, WifiOff } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiErrorBanner } from '@/components/ApiErrorBanner';
import { DataAge } from '@/components/DataAge';
import { OneTapReportSheet } from '@/features/reports/OneTapReportSheet';
import { checkReportRateLimit, recordReportTimestamp } from '@/features/reports/reportRateLimit';
import { ReportsMap } from '@/features/reports/ReportsMap';
import {
  canConfirmReport,
  checkGpsAccuracyForReport,
  formatExpiryCountdown,
  isReportConfirmed,
} from '@/features/reports/reportUtils';
import { useOfflineReportSync } from '@/features/reports/useOfflineReportSync';
import { NetworkError, TimeoutError, useProvider } from '@/lib/api';
import { DEMO_ROUTE, interpolateNh65Coord } from '@/lib/api/demoFixtures';
import {
  captureVoiceTranscript,
  isVoiceRecognitionSupported,
  parseSpokenReport,
  speakVoiceConfirmation,
  type ReportCategory,
} from '@/lib/speech/voiceReport';
import { useAppStore, useToastStore } from '@/store';
import type { FogLevel } from '@/types/domain';

const CONFIRMED_BY_ME_STORAGE_KEY = 'fogguard:confirmed_report_ids';

function loadConfirmedByMe(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(CONFIRMED_BY_ME_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function ReportPage() {
  const [searchParams] = useSearchParams();
  const provider = useProvider();
  const mode = useAppStore((s) => s.mode);
  const deviceId = useAppStore((s) => s.deviceId);
  const isOnline = useAppStore((s) => s.isOnline);
  const userPosition = useAppStore((s) => s.userPosition);
  const reports = useAppStore((s) => s.reports);
  const currentRoute = useAppStore((s) => s.currentRoute);
  const voiceEnabled = useAppStore((s) => s.voiceEnabled);
  const voiceLang = useAppStore((s) => s.voiceLang);

  const setReports = useAppStore((s) => s.setReports);
  const setUserPosition = useAppStore((s) => s.setUserPosition);
  const pushToast = useToastStore((s) => s.pushToast);

  const [submitting, setSubmitting] = useState(false);
  const [listeningVoice, setListeningVoice] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [confirmedByMeIds, setConfirmedByMeIds] = useState<Set<string>>(loadConfirmedByMe);
  const [reportsMeta, setReportsMeta] = useState<{ fetchedAt: string | null; stale: boolean }>({
    fetchedAt: null,
    stale: false,
  });
  const [reportsError, setReportsError] = useState<string | null>(null);

  const voiceSupported = isVoiceRecognitionSupported();

  const loadReports = useCallback(async () => {
    try {
      setReportsError(null);
      const bounds = userPosition
        ? {
            min_lat: userPosition.lat - 1.5,
            min_lon: userPosition.lon - 1.5,
            max_lat: userPosition.lat + 1.5,
            max_lon: userPosition.lon + 1.5,
          }
        : { min_lat: 15, min_lon: 77, max_lat: 19, max_lon: 82 };
      const res = await provider.getReports(bounds);
      setReports(res.data);
      setReportsMeta({ fetchedAt: res.fetched_at, stale: res.stale });
    } catch {
      if (mode === 'live') {
        setReportsError('Unable to fetch nearby hazard reports.');
      }
    }
  }, [mode, provider, setReports, userPosition]);

  const { queuedItems, enqueueReport } = useOfflineReportSync(provider, (sent) => {
    setReports([...sent, ...useAppStore.getState().reports]);
  });

  // Ensure GPS position in LIVE mode or NH65 demo default in DEMO mode
  useEffect(() => {
    if (mode === 'demo') {
      if (!userPosition) {
        const [lat, lon] = interpolateNh65Coord(62.5);
        setUserPosition({
          lat,
          lon,
          accuracy_m: 12,
          updated_at: new Date().toISOString(),
        });
      }
      return;
    }

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setUserPosition({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy_m: pos.coords.accuracy,
          heading: pos.coords.heading ?? null,
          updated_at: new Date().toISOString(),
        });
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [mode, setUserPosition, userPosition]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  // Listen for demo cross-tab storage updates so a 2nd browser tab sees new reports immediately
  useEffect(() => {
    if (mode !== 'demo') return;
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'fogguard:demo_reports_v1') {
        void loadReports();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [loadReports, mode]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const gpsCheck = checkGpsAccuracyForReport(userPosition);
  const rateLimit = checkReportRateLimit(deviceId, nowMs);

  const submitReportPayload = useCallback(
    async (payload: {
      type: ReportCategory;
      visibility_class?: FogLevel;
      note?: string;
      spokenConfirm?: string;
    }) => {
      const latestGps = checkGpsAccuracyForReport(userPosition);
      if (!latestGps.ok || !userPosition) {
        pushToast({
          title: 'Report blocked by GPS accuracy',
          description: latestGps.reason,
          variant: 'error',
        });
        return;
      }

      const limit = checkReportRateLimit(deviceId);
      if (!limit.allowed) {
        pushToast({
          title: 'Rate limit reached',
          description: limit.message,
          variant: 'warning',
        });
        return;
      }

      const input = {
        device_id: deviceId,
        type: payload.type,
        lat: userPosition.lat,
        lon: userPosition.lon,
        visibility_class: payload.visibility_class,
        note: payload.note,
      };

      setSubmitting(true);
      try {
        if (!isOnline) {
          await enqueueReport(input);
          recordReportTimestamp(deviceId);
          setNowMs(Date.now());
          return;
        }

        const created = await provider.createReport(input);
        recordReportTimestamp(deviceId);
        setNowMs(Date.now());
        setReports([created, ...reports]);
        pushToast({
          title: `${payload.type.replace('_', ' ')} reported`,
          description: 'Visible on the map for nearby drivers.',
          variant: 'success',
        });
        if (payload.spokenConfirm) {
          speakVoiceConfirmation(payload.spokenConfirm, voiceLang, voiceEnabled);
        }
      } catch (error) {
        if (error instanceof NetworkError || error instanceof TimeoutError) {
          await enqueueReport(input);
          recordReportTimestamp(deviceId);
          setNowMs(Date.now());
        } else {
          pushToast({
            title: 'Could not submit report',
            description: error instanceof Error ? error.message : 'Unexpected server error',
            variant: 'error',
          });
        }
      } finally {
        setSubmitting(false);
      }
    },
    [
      deviceId,
      enqueueReport,
      isOnline,
      provider,
      pushToast,
      reports,
      setReports,
      userPosition,
      voiceEnabled,
      voiceLang,
    ],
  );

  const handleVoiceReport = useCallback(async () => {
    if (!voiceSupported) {
      pushToast({
        title: 'Voice recognition unsupported',
        description: 'Use the one-tap buttons below to submit a report.',
        variant: 'info',
      });
      return;
    }

    setListeningVoice(true);
    try {
      const transcript = await captureVoiceTranscript(voiceLang);
      if (!transcript) {
        pushToast({
          title: 'No speech captured',
          description: 'Tap one of the 5 report buttons below or try Voice report again.',
          variant: 'warning',
        });
        return;
      }
      const parsed = parseSpokenReport(transcript);
      await submitReportPayload({
        type: parsed.type,
        visibility_class: parsed.visibility_class,
        note: parsed.note,
        spokenConfirm: parsed.confirmationText,
      });
    } finally {
      setListeningVoice(false);
    }
  }, [pushToast, submitReportPayload, voiceLang, voiceSupported]);

  const handleConfirmReport = useCallback(
    async (reportId: string) => {
      try {
        const updated = await provider.confirmReport(reportId, deviceId);
        const nextSet = new Set(confirmedByMeIds);
        nextSet.add(reportId);
        setConfirmedByMeIds(nextSet);
        try {
          window.localStorage.setItem(
            CONFIRMED_BY_ME_STORAGE_KEY,
            JSON.stringify(Array.from(nextSet)),
          );
        } catch {
          // ignore
        }
        setReports(reports.map((r) => (r.id === reportId ? updated : r)));
        pushToast({
          title: 'Report confirmed',
          description: `Total confirmations: ${updated.confirmations}`,
          variant: 'success',
        });
      } catch (error) {
        pushToast({
          title: 'Could not confirm report',
          description: error instanceof Error ? error.message : 'Please try again.',
          variant: 'error',
        });
      }
    },
    [confirmedByMeIds, deviceId, provider, pushToast, reports, setReports],
  );

  const prefillFog = searchParams.get('prefill') === 'fog';
  const prefillVisParam = searchParams.get('visibility_class') as FogLevel | null;

  const routeGeometry =
    currentRoute?.geometry ?? (mode === 'demo' ? DEMO_ROUTE.geometry : undefined);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            Report Visibility or Hazard
          </h1>
          <p className="text-sm text-slate-300">
            Anonymous community reports help drivers slow down before zero-visibility zones.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/camera"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-400/60 bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            <span>Check visibility with camera</span>
          </Link>

          <div className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200">
            <MapPin className="h-4 w-4 text-sky-400" aria-hidden="true" />
            {userPosition ? (
              <span>
                {userPosition.lat.toFixed(4)}, {userPosition.lon.toFixed(4)}
                {typeof userPosition.accuracy_m === 'number'
                  ? ` (±${Math.round(userPosition.accuracy_m)} m)`
                  : ''}
              </span>
            ) : (
              <span>Acquiring GPS…</span>
            )}
          </div>
        </div>
      </header>

      {queuedItems.length > 0 ? (
        <div
          role="status"
          data-testid="offline-queue-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400 bg-amber-950/75 px-4 py-3 text-sm font-semibold text-amber-100"
        >
          <div className="flex items-center gap-2">
            <WifiOff className="h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
            <span>
              Queued — will send when online ({queuedItems.length}{' '}
              {queuedItems.length === 1 ? 'report' : 'reports'} waiting)
            </span>
          </div>
          <span className="text-xs text-amber-200">Stored in IndexedDB</span>
        </div>
      ) : null}

      <OneTapReportSheet
        submitting={submitting}
        gpsBlockedReason={gpsCheck.ok ? undefined : gpsCheck.reason}
        rateLimitRemaining={rateLimit.remaining}
        rateLimitMessage={rateLimit.message}
        voiceSupported={voiceSupported}
        listeningVoice={listeningVoice}
        initialFogOpen={prefillFog}
        initialFogVisibility={prefillVisParam ?? undefined}
        onSubmitReport={submitReportPayload}
        onVoiceReport={handleVoiceReport}
      />

      <section aria-label="Hazard reports map" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-white">Live Hazard Map</h2>
          <DataAge fetchedAt={reportsMeta.fetchedAt} stale={reportsMeta.stale} />
        </div>
        {reportsError ? (
          <ApiErrorBanner message={reportsError} onRetry={() => void loadReports()} />
        ) : null}
        <ReportsMap
          reports={reports}
          currentDeviceId={deviceId}
          userPosition={userPosition}
          routeGeometry={routeGeometry}
          confirmedByMeIds={confirmedByMeIds}
          onConfirmReport={handleConfirmReport}
        />
      </section>

      <section aria-label="Active reports list" className="space-y-3">
        <h2 className="text-base font-bold text-white">Recent Reports ({reports.length})</h2>
        {reports.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 text-sm text-slate-300">
            No reports in this area yet.
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {reports
              .filter((r) => !r.dismissed)
              .map((report) => {
                const confirmed = isReportConfirmed(report);
                const confirmCheck = canConfirmReport(
                  report,
                  deviceId,
                  userPosition,
                  confirmedByMeIds,
                );
                return (
                  <li
                    key={report.id}
                    data-testid={`report-card-${report.type}`}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-base font-extrabold capitalize text-white">
                          {report.type.replace('_', ' ')}
                        </span>
                        <span
                          className={
                            confirmed
                              ? 'inline-flex items-center gap-1 rounded-full border border-emerald-400/60 bg-emerald-950/70 px-2.5 py-0.5 text-xs font-bold text-emerald-200'
                              : 'inline-flex items-center gap-1 rounded-full border border-amber-400/60 bg-amber-950/70 px-2.5 py-0.5 text-xs font-bold text-amber-200'
                          }
                        >
                          {confirmed ? (
                            <>
                              <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              Confirmed
                            </>
                          ) : (
                            'Unconfirmed'
                          )}
                        </span>
                      </div>

                      {report.visibility_class ? (
                        <p className="mt-1 text-xs font-medium text-amber-300">
                          Estimated visibility: {report.visibility_class.replace('_', ' ')}
                        </p>
                      ) : null}

                      {report.note ? (
                        <p className="mt-1.5 text-sm text-slate-200">{report.note}</p>
                      ) : null}
                    </div>

                    <div className="space-y-2 border-t border-slate-800 pt-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                        <span>
                          <strong>{report.confirmations}</strong>{' '}
                          {report.confirmations === 1 ? 'confirmation' : 'confirmations'}
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-300">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          {formatExpiryCountdown(report.created_at, undefined, nowMs)}
                        </span>
                      </div>

                      {confirmCheck.allowed ? (
                        <button
                          type="button"
                          onClick={() => void handleConfirmReport(report.id)}
                          data-testid={`confirm-report-btn-${report.id}`}
                          className="min-h-[48px] w-full rounded-xl bg-amber-400 px-3 py-2 text-sm font-extrabold text-slate-950 hover:bg-amber-300"
                        >
                          Confirm — I see it too
                        </button>
                      ) : report.device_id === deviceId ? (
                        <p className="text-xs text-slate-400">Submitted by this device</p>
                      ) : confirmCheck.reason ? (
                        <p className="text-xs text-slate-400">{confirmCheck.reason}</p>
                      ) : null}
                    </div>
                  </li>
                );
              })}
          </ul>
        )}
      </section>
    </div>
  );
}
