import { useCallback, useEffect, useRef, useState } from 'react';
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
import { haversineKm } from '@/lib/geo/route';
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

  const fetchSeqRef = useRef(0);
  const lastFetchedAnchorRef = useRef<{ lat: number; lon: number } | null>(null);

  const loadReports = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    try {
      setReportsError(null);
      const pos = useAppStore.getState().userPosition;
      const routeOrigin = useAppStore.getState().currentRoute?.from;
      const anchor = pos ?? routeOrigin;
      if (anchor) {
        lastFetchedAnchorRef.current = { lat: anchor.lat, lon: anchor.lon };
      }
      const bounds = anchor
        ? {
            min_lat: anchor.lat - 1.5,
            min_lon: anchor.lon - 1.5,
            max_lat: anchor.lat + 1.5,
            max_lon: anchor.lon + 1.5,
          }
        : mode === 'demo'
          ? { min_lat: 15, min_lon: 77, max_lat: 19, max_lon: 82 }
          : { min_lat: 6, min_lon: 68, max_lat: 37, max_lon: 98 };
      const res = await provider.getReports(bounds);
      if (seq !== fetchSeqRef.current) return;
      setReports(res.data);
      setReportsMeta({ fetchedAt: res.fetched_at, stale: res.stale });
    } catch {
      if (seq !== fetchSeqRef.current) return;
      if (mode === 'live') {
        setReportsError('Unable to fetch nearby hazard reports.');
      }
    }
  }, [mode, provider, setReports]);

  const { queuedItems, enqueueReport } = useOfflineReportSync(provider, (sent) => {
    const existing = useAppStore.getState().reports;
    const sentIds = new Set(sent.map((item) => item.id));
    setReports([...sent, ...existing.filter((r) => !sentIds.has(r.id))]);
  });

  // Ensure GPS position in LIVE mode (watch registered once per mode) or NH65 demo default
  useEffect(() => {
    if (mode === 'demo') {
      if (!useAppStore.getState().userPosition) {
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
  }, [mode, setUserPosition]);

  // Initial load + 30s background poll (cancels/ignores outdated responses cleanly)
  useEffect(() => {
    void loadReports();
    const poll = window.setInterval(() => {
      void loadReports();
    }, 30_000);
    return () => {
      fetchSeqRef.current += 1;
      window.clearInterval(poll);
    };
  }, [loadReports]);

  // Only re-fetch reports on GPS movement when anchor shifts > 5 km
  useEffect(() => {
    if (!userPosition) return;
    const prev = lastFetchedAnchorRef.current;
    if (!prev || haversineKm(prev, userPosition) > 5) {
      void loadReports();
    }
  }, [loadReports, userPosition]);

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
        const latest = useAppStore.getState().reports;
        setReports([created, ...latest.filter((r) => r.id !== created.id)]);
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
        setReports(
          useAppStore
            .getState()
            .reports.map((r) => (r.id === reportId ? updated : r)),
        );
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
    [confirmedByMeIds, deviceId, provider, pushToast, setReports],
  );

  const prefillFog = searchParams.get('prefill') === 'fog';
  const prefillVisParam = searchParams.get('visibility_class') as FogLevel | null;

  const routeGeometry =
    currentRoute?.geometry ?? (mode === 'demo' ? DEMO_ROUTE.geometry : undefined);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-pine">
            Report Visibility or Hazard
          </h1>
          <p className="text-sm text-muted">
            Anonymous community reports help drivers slow down before zero-visibility zones.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/camera"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-pine/40 bg-canvas px-3 py-1.5 text-xs font-bold text-pine transition-colors hover:bg-leaf/50"
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            <span>Check visibility with camera</span>
          </Link>

          <div className="inline-flex items-center gap-2 rounded-xl border border-leaf/70 bg-card px-3 py-2 text-xs text-ink shadow-sm">
            <MapPin className="h-4 w-4 text-pine" aria-hidden="true" />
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
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-pine/40 bg-leaf/50 px-4 py-3 text-sm font-semibold text-ink shadow-sm"
        >
          <div className="flex items-center gap-2">
            <WifiOff className="h-5 w-5 shrink-0 text-pine" aria-hidden="true" />
            <span>
              Queued — will send when online ({queuedItems.length}{' '}
              {queuedItems.length === 1 ? 'report' : 'reports'} waiting)
            </span>
          </div>
          <span className="text-xs text-muted">Stored in IndexedDB</span>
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
          <h2 className="text-base font-bold text-pine">Live Hazard Map</h2>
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
        <h2 className="text-base font-bold text-pine">Recent Reports ({reports.length})</h2>
        {reports.length === 0 ? (
          <div className="rounded-xl border border-leaf/70 bg-card p-5 text-sm text-muted shadow-sm">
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
                    className="flex flex-col justify-between gap-3 rounded-xl border border-leaf/70 bg-card p-4 shadow-sm"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-base font-extrabold capitalize text-pine">
                          {report.type.replace('_', ' ')}
                        </span>
                        <span
                          className={
                            confirmed
                              ? 'inline-flex items-center gap-1 rounded-full border border-pine/30 bg-moss px-2.5 py-0.5 text-xs font-bold text-ink'
                              : 'inline-flex items-center gap-1 rounded-full border border-leaf bg-leaf/60 px-2.5 py-0.5 text-xs font-bold text-pine'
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
                        <p className="mt-1 text-xs font-medium text-ink/85">
                          Estimated visibility: {report.visibility_class.replace('_', ' ')}
                        </p>
                      ) : null}

                      {report.note ? (
                        <p className="mt-1.5 text-sm text-ink">{report.note}</p>
                      ) : null}
                    </div>

                    <div className="space-y-2 border-t border-linen pt-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                        <span>
                          <strong className="text-ink">{report.confirmations}</strong>{' '}
                          {report.confirmations === 1 ? 'confirmation' : 'confirmations'}
                        </span>
                        <span className="inline-flex items-center gap-1 text-muted">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          {formatExpiryCountdown(report.created_at, undefined, nowMs)}
                        </span>
                      </div>

                      {confirmCheck.allowed ? (
                        <button
                          type="button"
                          onClick={() => void handleConfirmReport(report.id)}
                          data-testid={`confirm-report-btn-${report.id}`}
                          className="min-h-[48px] w-full rounded-xl bg-moss px-3 py-2 text-sm font-extrabold text-ink transition-colors hover:bg-pine hover:text-canvas"
                        >
                          Confirm — I see it too
                        </button>
                      ) : report.device_id === deviceId ? (
                        <p className="text-xs text-muted">Submitted by this device</p>
                      ) : confirmCheck.reason ? (
                        <p className="text-xs text-muted">{confirmCheck.reason}</p>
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
