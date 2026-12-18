import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Copy,
  Hospital,
  MessageSquare,
  Navigation,
  PhoneCall,
  Share2,
  Shield,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { DataAge } from '@/components/DataAge';
import {
  detectCountryCode,
  enrichAndFilterPois,
  formatPoiDistance,
} from '@/features/nearby/nearbyUtils';
import { loadRoutePack } from '@/features/offline/routePack';
import {
  needsExplicitMotionPermission,
  requestMotionPermission,
  type MotionPermissionState,
} from '@/features/sos/crash';
import { loadEmergencyContacts, type EmergencyContact } from '@/features/sos/emergencyContacts';
import { EmergencyContactsCard } from '@/features/sos/EmergencyContactsCard';
import { buildSosSmsBody, buildSosSmsUrl } from '@/features/sos/sosUtils';
import { useProvider } from '@/lib/api';
import { DEMO_ROUTE, interpolateNh65Coord } from '@/lib/api/demoFixtures';
import { useAppStore, useToastStore } from '@/store';
import type { EmergencyNumbers, Poi } from '@/types/domain';

type SosPhase = 'countdown' | 'active' | 'standby';

const SOS_COUNTDOWN_SEC = 10;

export function SosPage() {
  const [searchParams] = useSearchParams();
  const provider = useProvider();

  const mode = useAppStore((s) => s.mode);
  const deviceId = useAppStore((s) => s.deviceId);
  const currentRoute = useAppStore((s) => s.currentRoute);
  const userPosition = useAppStore((s) => s.userPosition);
  const setUserPosition = useAppStore((s) => s.setUserPosition);
  const setCrashPromptOpen = useAppStore((s) => s.setCrashPromptOpen);
  const pushToast = useToastStore((s) => s.pushToast);

  const initialPhase: SosPhase =
    searchParams.get('immediate') === '1'
      ? 'active'
      : searchParams.get('setup') === '1'
        ? 'standby'
        : 'countdown';

  const [phase, setPhase] = useState<SosPhase>(initialPhase);
  const [secondsLeft, setSecondsLeft] = useState(SOS_COUNTDOWN_SEC);
  const [contacts, setContacts] = useState<EmergencyContact[]>(() => loadEmergencyContacts());
  const [emergencyNumbers, setEmergencyNumbers] = useState<EmergencyNumbers | null>(null);
  const [pois, setPois] = useState<Poi[]>([]);
  const [sosDataMeta, setSosDataMeta] = useState<{ fetchedAt: string | null; stale: boolean }>({
    fetchedAt: null,
    stale: false,
  });
  const [shareState, setShareState] = useState<{ shareId: string; fullUrl: string } | null>(null);
  const [sharingBusy, setSharingBusy] = useState(false);
  const [motionPermission, setMotionPermission] = useState<MotionPermissionState>(() =>
    needsExplicitMotionPermission() ? 'unknown' : 'granted',
  );

  const effectiveRoute = currentRoute ?? (mode === 'demo' ? DEMO_ROUTE : null);
  const countryCode = detectCountryCode(effectiveRoute);

  const effectivePosition = useMemo(() => {
    if (userPosition) return userPosition;
    if (mode === 'demo') {
      const [lat, lon] = interpolateNh65Coord(62.5);
      return {
        lat,
        lon,
        accuracy_m: 12,
        updated_at: new Date().toISOString(),
      };
    }
    return null;
  }, [mode, userPosition]);

  // Acquire live GPS while on /sos
  useEffect(() => {
    if (mode !== 'live' || typeof navigator === 'undefined' || !('geolocation' in navigator)) {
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

  // 10-second cancel countdown
  useEffect(() => {
    if (phase !== 'countdown') {
      return;
    }
    setSecondsLeft(SOS_COUNTDOWN_SEC);
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          setPhase('active');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  // Load emergency numbers & nearby trauma / police POIs (with cache fallback via LiveProvider)
  useEffect(() => {
    let cancelled = false;
    const anchor = effectivePosition ?? DEMO_ROUTE.from;
    const radiusKm = effectiveRoute ? 300 : 30;

    async function loadSosContext() {
      if (!useAppStore.getState().isOnline && mode === 'live') {
        const pack = await loadRoutePack();
        if (pack && !cancelled) {
          setEmergencyNumbers(pack.emergencyNumbers);
          setPois(pack.pois);
          setSosDataMeta({ fetchedAt: pack.segments_fetched_at, stale: true });
          return;
        }
      }

      try {
        const [numRes, poiRes] = await Promise.all([
          provider.getEmergencyNumbers(countryCode),
          provider.getPois({
            lat: anchor.lat,
            lon: anchor.lon,
            radius_km: radiusKm,
            types: ['hospital', 'police'],
          }),
        ]);
        if (cancelled) return;
        setEmergencyNumbers(numRes.data);
        setPois(poiRes.data);
        setSosDataMeta({ fetchedAt: poiRes.fetched_at, stale: poiRes.stale || numRes.stale });
      } catch {
        const pack = await loadRoutePack();
        if (pack && !cancelled) {
          setEmergencyNumbers(pack.emergencyNumbers);
          setPois(pack.pois);
          setSosDataMeta({ fetchedAt: pack.segments_fetched_at, stale: true });
        }
      }
    }

    void loadSosContext();
    return () => {
      cancelled = true;
    };
  }, [countryCode, effectivePosition, effectiveRoute, mode, provider]);

  // Auto-update live location share every 20 s while /sos stays open
  useEffect(() => {
    if (!shareState || !effectivePosition) {
      return;
    }
    const interval = window.setInterval(() => {
      void provider
        .updateShare(shareState.shareId, effectivePosition.lat, effectivePosition.lon)
        .catch(() => undefined);
    }, 20_000);
    return () => window.clearInterval(interval);
  }, [effectivePosition, provider, shareState]);

  const nearestTrauma = useMemo(() => {
    const medical = enrichAndFilterPois(pois, {
      tab: 'medical',
      userPosition: effectivePosition,
      routeGeometry: effectiveRoute?.geometry,
    });
    return medical[0] ?? null;
  }, [effectivePosition, effectiveRoute?.geometry, pois]);

  const nearestPolice = useMemo(() => {
    const police = enrichAndFilterPois(pois, {
      tab: 'police',
      userPosition: effectivePosition,
      routeGeometry: effectiveRoute?.geometry,
    });
    return police[0] ?? null;
  }, [effectivePosition, effectiveRoute?.geometry, pois]);

  const handleShareLocation = useCallback(async () => {
    if (!effectivePosition || sharingBusy) return;
    setSharingBusy(true);
    try {
      const session = await provider.createShare(
        deviceId,
        effectivePosition.lat,
        effectivePosition.lon,
      );
      const fullUrl = session.url.startsWith('http')
        ? session.url
        : `${window.location.origin}${session.url.startsWith('/') ? '' : '/'}${session.url}`;

      setShareState({ shareId: session.share_id, fullUrl });

      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({
            title: 'FogGuard Live SOS Location',
            text: 'Follow my live location on FogGuard:',
            url: fullUrl,
          });
        } catch {
          // User cancelled native share sheet; link remains visible for copy.
        }
      } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(fullUrl).catch(() => undefined);
      }

      pushToast({
        title: 'Live location sharing active',
        description: 'Updating every 20 seconds while this screen remains open.',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Could not start live share',
        description: err instanceof Error ? err.message : 'Check network connection or use SMS.',
        variant: 'error',
      });
    } finally {
      setSharingBusy(false);
    }
  }, [deviceId, effectivePosition, provider, pushToast, sharingBusy]);

  const handleCopyShareLink = async () => {
    if (!shareState) return;
    try {
      await navigator.clipboard.writeText(shareState.fullUrl);
      pushToast({ title: 'Share link copied', variant: 'success' });
    } catch {
      pushToast({ title: 'Copy link manually from the box', variant: 'info' });
    }
  };

  const handleRequestMotion = async () => {
    const result = await requestMotionPermission();
    setMotionPermission(result);
    pushToast({
      title:
        result === 'granted'
          ? 'Crash motion sensor enabled'
          : 'Motion sensor permission not granted',
      variant: result === 'granted' ? 'success' : 'warning',
    });
  };

  const emergencyDial = emergencyNumbers?.general ?? '112';
  const smsHref = buildSosSmsUrl(contacts, effectivePosition);
  const smsPreview = buildSosSmsBody(effectivePosition);

  if (phase === 'countdown') {
    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sos-countdown-heading"
        data-testid="sos-countdown-screen"
        className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-red-800 p-6 text-center text-white"
      >
        <ShieldAlert className="h-16 w-16 text-amber-200" aria-hidden="true" />
        <h1
          id="sos-countdown-heading"
          className="mt-4 text-3xl font-black tracking-tight sm:text-4xl"
        >
          Emergency SOS Activating
        </h1>
        <p className="mt-2 max-w-md text-base font-medium text-red-100">
          Emergency call, offline SMS alert, and nearby trauma care options will open in:
        </p>

        <div
          data-testid="sos-countdown-timer"
          className="my-8 text-7xl font-black tabular-nums text-amber-200"
        >
          {secondsLeft}
        </div>

        <div className="flex w-full max-w-md flex-col gap-3">
          <button
            type="button"
            onClick={() => setPhase('standby')}
            data-testid="sos-cancel-btn"
            className="inline-flex min-h-[72px] w-full items-center justify-center gap-3 rounded-2xl border-4 border-white bg-slate-950 px-6 py-4 text-2xl font-black uppercase tracking-wider text-white shadow-2xl hover:bg-slate-800"
          >
            <XCircle className="h-7 w-7" aria-hidden="true" />
            <span>CANCEL</span>
          </button>

          <button
            type="button"
            onClick={() => setPhase('active')}
            data-testid="sos-skip-countdown-btn"
            className="min-h-[48px] rounded-xl border border-red-200 bg-red-700 px-4 py-2 text-sm font-bold text-white hover:bg-red-600"
          >
            Open SOS Actions Now
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'active') {
    return (
      <div
        data-testid="sos-active-screen"
        className="mx-auto flex w-full max-w-4xl flex-col gap-5 rounded-3xl border-2 border-red-400 bg-red-950/90 p-4 text-white shadow-2xl sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-700/70 pb-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-xs font-black uppercase tracking-wider text-white">
              SOS Active · {countryCode}
            </span>
            <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">
              Emergency Assistance
            </h1>
            {sosDataMeta.fetchedAt ? (
              <div className="mt-1.5">
                <DataAge
                  fetchedAt={sosDataMeta.fetchedAt}
                  stale={sosDataMeta.stale}
                  className="text-red-100"
                />
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => setPhase('standby')}
            className="min-h-[44px] rounded-xl border border-red-300/60 bg-red-900 px-4 py-2 text-xs font-bold text-white hover:bg-red-800"
          >
            Standby &amp; Contacts
          </button>
        </div>

        {/* Big country-aware emergency Call button */}
        <a
          href={`tel:${emergencyDial}`}
          data-testid="sos-call-btn"
          className="inline-flex min-h-[72px] w-full items-center justify-center gap-3 rounded-2xl border-2 border-white bg-red-600 px-6 py-4 text-2xl font-black uppercase tracking-wide text-white shadow-xl hover:bg-red-500"
        >
          <PhoneCall className="h-7 w-7 shrink-0" aria-hidden="true" />
          <span>Call {emergencyDial}</span>
        </a>

        {/* Offline SMS link */}
        <div className="rounded-2xl border border-red-700 bg-slate-950/75 p-4">
          <a
            href={smsHref}
            data-testid="sos-sms-link"
            className="inline-flex min-h-[64px] w-full items-center justify-center gap-3 rounded-xl border-2 border-amber-300 bg-amber-400 px-5 py-3 text-lg font-black text-slate-950 hover:bg-amber-300"
          >
            <MessageSquare className="h-6 w-6 shrink-0" aria-hidden="true" />
            <span>
              Send SMS to my contacts
              {contacts.length > 0 ? ` (${contacts.length})` : ''}
            </span>
          </a>
          <p className="mt-2 text-xs text-slate-300">
            Works without mobile data via your phone&apos;s SMS app:
          </p>
          <p className="mt-1 break-all rounded-lg bg-slate-900 p-2 font-mono text-xs text-amber-200">
            {smsPreview}
          </p>
        </div>

        {/* Share live location */}
        <div className="rounded-2xl border border-red-700 bg-slate-950/75 p-4">
          <button
            type="button"
            disabled={sharingBusy || !effectivePosition}
            onClick={() => void handleShareLocation()}
            data-testid="sos-share-btn"
            className="inline-flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-xl border border-sky-400 bg-sky-700 px-5 py-3 text-base font-black text-white hover:bg-sky-600 disabled:opacity-50"
          >
            <Share2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{sharingBusy ? 'Creating share link…' : 'Share live location'}</span>
          </button>

          {shareState ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/50 bg-slate-900 p-3">
              <a
                href={shareState.fullUrl}
                data-testid="sos-share-url"
                className="min-w-0 flex-1 truncate font-mono text-xs text-sky-300 underline"
              >
                {shareState.fullUrl}
              </a>
              <button
                type="button"
                onClick={() => void handleCopyShareLink()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-700"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy</span>
              </button>
            </div>
          ) : null}
        </div>

        {/* Nearest Trauma Care + Nearest Police */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-red-700 bg-slate-950/80 p-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-red-300">
              <Hospital className="h-4 w-4" aria-hidden="true" />
              <span>Nearest Trauma Care</span>
            </div>
            {nearestTrauma ? (
              <div className="mt-2 space-y-2">
                <div className="text-base font-extrabold text-white">{nearestTrauma.poi.name}</div>
                <div className="text-xs text-slate-300">
                  {nearestTrauma.categoryLabel} · {formatPoiDistance(nearestTrauma.distanceKm)}
                </div>
                <div className="flex gap-2">
                  <a
                    href={nearestTrauma.navigateUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl bg-sky-600/30 px-3 py-2 text-xs font-bold text-sky-100"
                  >
                    <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                    Navigate
                  </a>
                  {nearestTrauma.telUrl ? (
                    <a
                      href={nearestTrauma.telUrl}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-600/30 px-3 py-2 text-xs font-bold text-emerald-100"
                    >
                      <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                      Call
                    </a>
                  ) : null}
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-300">No trauma hospital cached nearby.</p>
            )}
          </div>

          <div className="rounded-2xl border border-red-700 bg-slate-950/80 p-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
              <Shield className="h-4 w-4" aria-hidden="true" />
              <span>Nearest Police</span>
            </div>
            {nearestPolice ? (
              <div className="mt-2 space-y-2">
                <div className="text-base font-extrabold text-white">{nearestPolice.poi.name}</div>
                <div className="text-xs text-slate-300">
                  {formatPoiDistance(nearestPolice.distanceKm)}
                </div>
                <div className="flex gap-2">
                  <a
                    href={nearestPolice.navigateUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl bg-sky-600/30 px-3 py-2 text-xs font-bold text-sky-100"
                  >
                    <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                    Navigate
                  </a>
                  {nearestPolice.telUrl ? (
                    <a
                      href={nearestPolice.telUrl}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-600/30 px-3 py-2 text-xs font-bold text-emerald-100"
                    >
                      <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                      Call
                    </a>
                  ) : null}
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-300">
                Dial {emergencyNumbers?.police ?? '100'} for police assistance.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5" data-testid="sos-standby-screen">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-500/60 bg-slate-900 p-5">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            SOS Standby &amp; Emergency Setup
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            Configure local emergency contacts and crash detection, or trigger SOS immediately.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setPhase('countdown')}
          data-testid="sos-start-countdown-btn"
          className="inline-flex min-h-[56px] items-center gap-2 rounded-2xl border-2 border-red-200 bg-red-600 px-5 py-3 text-base font-black uppercase text-white hover:bg-red-500"
        >
          <PhoneCall className="h-5 w-5" aria-hidden="true" />
          <span>Start SOS Countdown</span>
        </button>
      </section>

      <EmergencyContactsCard contacts={contacts} onChange={setContacts} />

      <section
        aria-label="Crash detection"
        className="rounded-2xl border border-slate-800 bg-slate-900 p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-amber-300" aria-hidden="true" />
              <h2 className="text-base font-extrabold text-white">Crash Detection</h2>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              Monitors DeviceMotion for impacts &gt; 35 m/s² followed by speed &lt; 5 km/h within 10
              s, then starts a 30-second &ldquo;Are you OK?&rdquo; prompt.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {needsExplicitMotionPermission() || motionPermission !== 'granted' ? (
              <button
                type="button"
                onClick={() => void handleRequestMotion()}
                data-testid="motion-permission-btn"
                className="min-h-[44px] rounded-xl border border-slate-600 bg-slate-800 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700"
              >
                Enable Motion Sensor ({motionPermission})
              </button>
            ) : (
              <span className="inline-flex min-h-[36px] items-center rounded-full border border-emerald-500/60 bg-emerald-950/70 px-3 py-1 text-xs font-bold text-emerald-200">
                Motion sensor active
              </span>
            )}

            {mode === 'demo' ? (
              <button
                type="button"
                onClick={() => setCrashPromptOpen(true)}
                data-testid="simulate-crash-btn"
                className="min-h-[44px] rounded-xl border border-yellow-400 bg-yellow-400 px-4 py-2 text-xs font-black uppercase text-slate-950 hover:bg-yellow-300"
              >
                Simulate crash
              </button>
            ) : null}
          </div>
        </div>

        <p className="mt-3 rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs font-semibold text-amber-200">
          Works only while FogGuard is open on screen.
        </p>
      </section>
    </div>
  );
}
