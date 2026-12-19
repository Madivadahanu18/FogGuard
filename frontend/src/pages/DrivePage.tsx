import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Mic, PhoneCall, Volume2, VolumeX } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ApiErrorBanner } from '@/components/ApiErrorBanner';
import { DemoSimulatorControls, type SimMultiplier } from '@/features/drive/DemoSimulatorControls';
import { DriveAlertBanner } from '@/features/drive/DriveAlertBanner';
import { evaluateDriveContext } from '@/features/drive/hazardEngine';
import { SpeedPanel } from '@/features/drive/SpeedPanel';
import { useWakeLock } from '@/features/drive/useWakeLock';
import { NearbyPanel } from '@/features/nearby/NearbyPanel';
import { loadRoutePack } from '@/features/offline/routePack';
import { useProvider } from '@/lib/api';
import { DEMO_ROUTE } from '@/lib/api/demoFixtures';
import { buildRouteIndex, haversineKm, interpolateAlongRoute, snapToRoute } from '@/lib/geo/route';
import { VoiceAlertController, type SupportedVoiceLang } from '@/lib/speech/voiceAlerts';
import { captureVoiceTranscript, parseSpokenReport } from '@/lib/speech/voiceReport';
import { useAppStore, useToastStore } from '@/store';
import type { EmergencyNumbers, Poi, StoppedTraffic } from '@/types/domain';

const VOICE_LANGUAGES: Array<{ code: SupportedVoiceLang; label: string }> = [
  { code: 'en-IN', label: 'English (India)' },
  { code: 'hi-IN', label: 'हिन्दी (Hindi)' },
  { code: 'te-IN', label: 'తెలుగు (Telugu)' },
];

const DEMO_SIM_ROAD_SPEED_KMH = 75;

export function DrivePage() {
  const provider = useProvider();
  const mode = useAppStore((s) => s.mode);
  const deviceId = useAppStore((s) => s.deviceId);
  const currentRoute = useAppStore((s) => s.currentRoute);
  const segments = useAppStore((s) => s.segments);
  const reports = useAppStore((s) => s.reports);
  const userPosition = useAppStore((s) => s.userPosition);
  const speedKmh = useAppStore((s) => s.speedKmh);
  const voiceEnabled = useAppStore((s) => s.voiceEnabled);
  const voiceLang = useAppStore((s) => s.voiceLang);

  const setCurrentRoute = useAppStore((s) => s.setCurrentRoute);
  const setSegments = useAppStore((s) => s.setSegments);
  const setReports = useAppStore((s) => s.setReports);
  const setUserPosition = useAppStore((s) => s.setUserPosition);
  const setSpeedKmh = useAppStore((s) => s.setSpeedKmh);
  const setVoiceEnabled = useAppStore((s) => s.setVoiceEnabled);
  const setVoiceLang = useAppStore((s) => s.setVoiceLang);
  const pushToast = useToastStore((s) => s.pushToast);

  const [stoppedTraffic, setStoppedTraffic] = useState<StoppedTraffic[]>([]);
  const [pois, setPois] = useState<Poi[]>([]);
  const [emergencyNumbers, setEmergencyNumbers] = useState<EmergencyNumbers | null>(null);
  const [dataMeta, setDataMeta] = useState<{ fetchedAt: string | null; stale: boolean }>({
    fetchedAt: null,
    stale: false,
  });
  const [driveError, setDriveError] = useState<string | null>(null);

  // Demo simulator state
  const [simPlaying, setSimPlaying] = useState(false);
  const [simMultiplier, setSimMultiplier] = useState<SimMultiplier>(20);
  const [simKm, setSimKm] = useState(0);
  const [voiceHistory, setVoiceHistory] = useState<string[]>([]);
  const [reportingVoice, setReportingVoice] = useState(false);

  const voiceControllerRef = useRef<VoiceAlertController | null>(null);
  if (!voiceControllerRef.current) {
    voiceControllerRef.current = new VoiceAlertController();
  }

  const prevLiveGpsRef = useRef<{ lat: number; lon: number; ts: number } | null>(null);
  const simStartWallMsRef = useRef<number | null>(null);

  const { supported: wakeLockSupported, locked: wakeLockActive } = useWakeLock(true);

  const activeGeometry = useMemo(
    () => currentRoute?.geometry ?? (mode === 'demo' ? (DEMO_ROUTE.geometry ?? []) : []),
    [currentRoute, mode],
  );
  const routeIndex = useMemo(() => buildRouteIndex(activeGeometry), [activeGeometry]);
  const totalRouteKm = routeIndex.totalKm || currentRoute?.distance_km || 275;

  // Bootstrap route/segments/POIs/emergency numbers for active mode
  useEffect(() => {
    let cancelled = false;
    voiceControllerRef.current?.reset();
    setVoiceHistory([]);

    async function loadDriveData() {
      let route = currentRoute;
      if (mode === 'demo') {
        route = await provider.createRoute(DEMO_ROUTE.from, DEMO_ROUTE.to);
        if (!cancelled) {
          setCurrentRoute(route);
        }
      }

      if (!route && mode === 'live') {
        const online = useAppStore.getState().isOnline;
        if (!online) {
          const pack = await loadRoutePack();
          if (pack && !cancelled) {
            setCurrentRoute(pack.route);
            setSegments(pack.segments);
            setPois(pack.pois);
            setEmergencyNumbers(pack.emergencyNumbers);
            setReports(pack.reports);
            setDataMeta({ fetchedAt: pack.segments_fetched_at, stale: true });
          }
        }
        return;
      }

      const targetRouteId = route?.route_id ?? DEMO_ROUTE.route_id;
      const fromCoord = route?.from ?? DEMO_ROUTE.from;
      const toCoord = route?.to ?? DEMO_ROUTE.to;
      const online = useAppStore.getState().isOnline;

      if (!online && mode === 'live') {
        const pack = await loadRoutePack();
        if (pack && !cancelled) {
          setCurrentRoute(pack.route);
          setSegments(pack.segments);
          setPois(pack.pois);
          setEmergencyNumbers(pack.emergencyNumbers);
          setReports(pack.reports);
          setDataMeta({ fetchedAt: pack.segments_fetched_at, stale: true });
          return;
        }
      }

      const bounds = {
        min_lat: Math.min(fromCoord.lat, toCoord.lat) - 0.5,
        min_lon: Math.min(fromCoord.lon, toCoord.lon) - 0.5,
        max_lat: Math.max(fromCoord.lat, toCoord.lat) + 0.5,
        max_lon: Math.max(fromCoord.lon, toCoord.lon) + 0.5,
      };

      try {
        setDriveError(null);
        const [segResult, poiResult, emergencyResult, repResult, stoppedResult] =
          await Promise.allSettled([
            provider.getRouteSegments(targetRouteId),
            provider.getPois({ lat: fromCoord.lat, lon: fromCoord.lon, radius_km: 25 }),
            provider.getEmergencyNumbers(route?.country_code ?? 'IN'),
            provider.getReports(bounds),
            provider.getStoppedTraffic(targetRouteId),
          ]);
        if (cancelled) return;
        if (segResult.status === 'fulfilled') {
          setSegments(segResult.value.data);
          setDataMeta({ fetchedAt: segResult.value.fetched_at, stale: segResult.value.stale });
        }
        if (poiResult.status === 'fulfilled') {
          setPois(poiResult.value.data);
        }
        if (emergencyResult.status === 'fulfilled') {
          setEmergencyNumbers(emergencyResult.value.data);
        }
        if (repResult.status === 'fulfilled') {
          setReports(repResult.value.data);
        }
        if (stoppedResult.status === 'fulfilled') {
          setStoppedTraffic(stoppedResult.value.data);
        }
      } catch {
        if (!online && mode === 'live') {
          const pack = await loadRoutePack();
          if (pack && !cancelled) {
            setCurrentRoute(pack.route);
            setSegments(pack.segments);
            setPois(pack.pois);
            setEmergencyNumbers(pack.emergencyNumbers);
            setReports(pack.reports);
            setDataMeta({ fetchedAt: pack.segments_fetched_at, stale: true });
            return;
          }
        }
        if (!cancelled && mode === 'live') {
          setDriveError('Live corridor updates unavailable.');
        }
      }
    }

    void loadDriveData();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, provider]);

  // Poll stopped traffic every 30 s and route segments every 5 min
  useEffect(() => {
    const routeId = currentRoute?.route_id ?? (mode === 'demo' ? DEMO_ROUTE.route_id : null);
    if (!routeId) return;

    const stoppedInterval = window.setInterval(() => {
      void provider
        .getStoppedTraffic(routeId)
        .then((res) => setStoppedTraffic(res.data))
        .catch(() => undefined);
    }, 30_000);

    const segmentsInterval = window.setInterval(() => {
      void provider
        .getRouteSegments(routeId)
        .then((res) => {
          setSegments(res.data);
          setDataMeta({ fetchedAt: res.fetched_at, stale: res.stale });
        })
        .catch(() => undefined);
    }, 300_000);

    return () => {
      window.clearInterval(stoppedInterval);
      window.clearInterval(segmentsInterval);
    };
  }, [currentRoute?.route_id, mode, provider, setSegments]);

  // LIVE GPS watchPosition
  useEffect(() => {
    if (mode !== 'live') {
      return;
    }
    setSimPlaying(false);
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const { latitude, longitude, speed, heading, accuracy } = position.coords;
        const now = Date.now();
        let computedSpeedKmh = 0;

        if (typeof speed === 'number' && !Number.isNaN(speed) && speed >= 0) {
          computedSpeedKmh = speed * 3.6;
        } else if (prevLiveGpsRef.current) {
          const dtHours = (now - prevLiveGpsRef.current.ts) / 3_600_000;
          if (dtHours > 0.0002) {
            const distKm = haversineKm(
              [prevLiveGpsRef.current.lat, prevLiveGpsRef.current.lon],
              [latitude, longitude],
            );
            const raw = distKm / dtHours;
            computedSpeedKmh = raw < 1.5 ? 0 : Math.min(raw, 180);
          }
        }

        prevLiveGpsRef.current = { lat: latitude, lon: longitude, ts: now };
        setSpeedKmh(Number(computedSpeedKmh.toFixed(1)));
        setUserPosition({
          lat: latitude,
          lon: longitude,
          accuracy_m: accuracy,
          heading: heading ?? null,
          updated_at: new Date(now).toISOString(),
        });
      },
      () => {
        // Geolocation permission denied or unavailable; keep previous state.
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [mode, setSpeedKmh, setUserPosition]);

  // LIVE telemetry every 15 s while moving
  useEffect(() => {
    if (mode !== 'live') return;

    const timer = window.setInterval(() => {
      const state = useAppStore.getState();
      if (state.mode !== 'live' || !state.userPosition || state.speedKmh <= 2) {
        return;
      }
      void provider
        .sendTelemetry({
          device_id: state.deviceId,
          lat: state.userPosition.lat,
          lon: state.userPosition.lon,
          speed_kmh: state.speedKmh,
          heading: state.userPosition.heading ?? 0,
        })
        .catch(() => undefined);
    }, 15_000);

    return () => window.clearInterval(timer);
  }, [mode, provider]);

  // DEMO simulator tick loop
  useEffect(() => {
    if (mode !== 'demo') return;

    const point = interpolateAlongRoute(activeGeometry, simKm);
    setUserPosition({
      lat: point.lat,
      lon: point.lon,
      heading: point.headingDeg,
      updated_at: new Date().toISOString(),
    });
  }, [activeGeometry, mode, setUserPosition, simKm]);

  useEffect(() => {
    if (mode !== 'demo' || !simPlaying) {
      if (mode === 'demo') {
        setSpeedKmh(0);
      }
      return;
    }

    setSpeedKmh(DEMO_SIM_ROAD_SPEED_KMH);
    if (simStartWallMsRef.current === null) {
      simStartWallMsRef.current = Date.now();
    }
    let lastTick = performance.now();

    const interval = window.setInterval(() => {
      const now = performance.now();
      const dtSec = Math.min(1, (now - lastTick) / 1000);
      lastTick = now;
      const kmDelta = (DEMO_SIM_ROAD_SPEED_KMH / 3600) * simMultiplier * dtSec;

      setSimKm((prev) => {
        const next = prev + kmDelta;
        if (next >= totalRouteKm) {
          setSimPlaying(false);
          setSpeedKmh(0);
          return totalRouteKm;
        }
        return next;
      });
    }, 200);

    return () => window.clearInterval(interval);
  }, [mode, setSpeedKmh, simMultiplier, simPlaying, totalRouteKm]);

  // Spacebar shortcut to pause/resume demo simulation cleanly even under driving lock
  useEffect(() => {
    if (mode !== 'demo') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && (e.target as HTMLElement)?.tagName !== 'INPUT') {
        e.preventDefault();
        setSimPlaying((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode]);

  // Snap current position to route & evaluate hazards
  const egoKm = useMemo(() => {
    if (mode === 'demo') {
      return simKm;
    }
    if (!userPosition || activeGeometry.length < 2) {
      return 0;
    }
    return snapToRoute(userPosition, activeGeometry).distanceAlongKm;
  }, [activeGeometry, mode, simKm, userPosition]);

  const driveContext = useMemo(
    () =>
      evaluateDriveContext({
        egoKm,
        geometry: activeGeometry,
        segments,
        reports,
        stoppedTraffic,
        pois,
        emergencyNumbers,
        fetchedAt: dataMeta.fetchedAt,
        stale: dataMeta.stale,
      }),
    [
      activeGeometry,
      dataMeta.fetchedAt,
      dataMeta.stale,
      egoKm,
      emergencyNumbers,
      pois,
      reports,
      segments,
      stoppedTraffic,
    ],
  );

  // Trigger Web Speech announcements
  useEffect(() => {
    const controller = voiceControllerRef.current;
    if (!controller) return;
    const announced = controller.maybeAnnounce(driveContext.primaryHazard, {
      enabled: voiceEnabled,
      lang: voiceLang,
      nowMs: Date.now(),
    });
    if (announced) {
      setVoiceHistory((prev) => [announced.text, ...prev.slice(0, 5)]);
    }
  }, [driveContext.primaryHazard, voiceEnabled, voiceLang]);

  const handleVoiceReport = useCallback(async () => {
    if (reportingVoice) return;
    setReportingVoice(true);
    try {
      const transcript = await captureVoiceTranscript(voiceLang);
      const parsed = parseSpokenReport(transcript ?? '');
      const pos =
        userPosition ??
        currentRoute?.from ??
        (mode === 'demo' ? { lat: DEMO_ROUTE.from.lat, lon: DEMO_ROUTE.from.lon } : null);
      if (!pos) {
        pushToast({
          title: 'Location required',
          description: 'Enable GPS or plan a route before submitting a voice report.',
          variant: 'warning',
        });
        return;
      }
      const created = await provider.createReport({
        device_id: deviceId,
        type: parsed.type,
        lat: pos.lat,
        lon: pos.lon,
        visibility_class: parsed.visibility_class,
        note: parsed.note,
      });
      setReports([created, ...reports]);
      pushToast({
        title: 'Voice report submitted',
        description: parsed.note,
        variant: 'success',
      });
    } catch {
      pushToast({
        title: 'Could not submit voice report',
        description: 'Try again when stopped or check connection.',
        variant: 'error',
      });
    } finally {
      setReportingVoice(false);
    }
  }, [deviceId, provider, pushToast, reportingVoice, reports, setReports, userPosition, voiceLang]);

  const isDrivingLocked = speedKmh > 10;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <DriveAlertBanner context={driveContext} />

      {driveError && !isDrivingLocked ? <ApiErrorBanner message={driveError} /> : null}

      <SpeedPanel speedKmh={speedKmh} advisorySpeedKmh={driveContext.effectiveAdvisorySpeedKmh} />

      {/* Primary >=56px driving action buttons (always shown) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Link
          to="/sos"
          data-testid="drive-sos-btn"
          className="inline-flex min-h-[64px] items-center justify-center gap-3 rounded-2xl border-2 border-red-200 bg-red-600 px-6 py-4 text-xl font-black uppercase tracking-wide text-white shadow-xl hover:bg-red-500"
        >
          <PhoneCall className="h-6 w-6 shrink-0" aria-hidden="true" />
          <span>SOS Emergency</span>
        </Link>

        <button
          type="button"
          onClick={() => void handleVoiceReport()}
          disabled={reportingVoice}
          data-testid="drive-voice-report-btn"
          className="inline-flex min-h-[64px] items-center justify-center gap-3 rounded-2xl border border-pine/30 bg-moss px-6 py-4 text-xl font-black uppercase tracking-wide text-ink shadow-md transition-colors hover:bg-pine hover:text-canvas disabled:bg-linen disabled:text-muted/60"
        >
          <Mic className="h-6 w-6 shrink-0" aria-hidden="true" />
          <span>{reportingVoice ? 'Listening…' : 'Voice report'}</span>
        </button>
      </div>

      {/* Non-essential controls hidden whenever speed > 10 km/h */}
      {!isDrivingLocked ? (
        <>
          {mode === 'demo' ? (
            <DemoSimulatorControls
              isPlaying={simPlaying}
              multiplier={simMultiplier}
              simKm={simKm}
              totalKm={totalRouteKm}
              onTogglePlay={() => setSimPlaying((p) => !p)}
              onSelectMultiplier={setSimMultiplier}
              onJumpKm={(km) => {
                setSimKm(km);
                voiceControllerRef.current?.reset();
              }}
              onReset={() => {
                setSimPlaying(false);
                setSpeedKmh(0);
                setSimKm(0);
                setVoiceHistory([]);
                voiceControllerRef.current?.reset();
              }}
            />
          ) : null}

          <section
            aria-label="Voice and screen controls"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-leaf/70 bg-card p-4 shadow-sm"
          >
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  if (voiceEnabled) {
                    voiceControllerRef.current?.cancel();
                  }
                  setVoiceEnabled(!voiceEnabled);
                }}
                data-testid="voice-mute-btn"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-pine/40 bg-canvas px-4 py-2 text-sm font-bold text-pine transition-colors hover:bg-leaf/50"
              >
                {voiceEnabled ? (
                  <>
                    <Volume2 className="h-4 w-4 text-pine" aria-hidden="true" />
                    <span>Voice alerts on</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="h-4 w-4 text-muted" aria-hidden="true" />
                    <span>Muted</span>
                  </>
                )}
              </button>

              <label className="flex items-center gap-2 text-sm font-semibold text-ink">
                <span>Language</span>
                <select
                  value={voiceLang}
                  onChange={(e) => setVoiceLang(e.target.value)}
                  data-testid="voice-lang-select"
                  className="min-h-[44px] rounded-xl border border-moss/60 bg-canvas px-3 py-1.5 text-sm text-ink"
                >
                  {VOICE_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="text-xs text-muted">
              Screen wake lock:{' '}
              <strong className="text-ink">
                {!wakeLockSupported ? 'Unsupported' : wakeLockActive ? 'Active' : 'Standby'}
              </strong>
            </div>
          </section>

          {voiceHistory.length > 0 ? (
            <section
              aria-label="Recent voice announcements"
              className="rounded-xl border border-leaf/70 bg-card p-4 shadow-sm"
            >
              <h2 className="text-xs font-bold uppercase tracking-wider text-pine">
                Recent Voice Announcements
              </h2>
              <ul className="mt-2 space-y-1 text-sm text-ink">
                {voiceHistory.map((item, idx) => (
                  <li key={`${idx}-${item}`}>• {item}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <NearbyPanel compact />
        </>
      ) : null}
    </div>
  );
}
