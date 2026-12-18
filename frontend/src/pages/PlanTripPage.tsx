import { useCallback, useEffect, useState } from 'react';
import { Download, Navigation, Search } from 'lucide-react';
import { MapContainer, Polyline, TileLayer, Tooltip } from 'react-leaflet';
import { Link } from 'react-router-dom';
import { ApiErrorBanner } from '@/components/ApiErrorBanner';
import { DataAge } from '@/components/DataAge';
import { FogLegend } from '@/components/FogLegend';
import { OfflineRouteSvg } from '@/features/offline/OfflineRouteSvg';
import {
  formatPackBytes,
  formatSavedTime,
  loadRoutePack,
  saveRoutePack,
  type RoutePack,
} from '@/features/offline/routePack';
import { ReportsMapLayer } from '@/features/reports/ReportsMapLayer';
import { useProvider } from '@/lib/api';
import { DEMO_ROUTE } from '@/lib/api/demoFixtures';
import { FOG_LEVEL_TOKENS } from '@/styles/fogTokens';
import { useAppStore, useToastStore } from '@/store';
import type { EmergencyNumbers, Poi } from '@/types/domain';

export function PlanTripPage() {
  const provider = useProvider();
  const mode = useAppStore((s) => s.mode);
  const deviceId = useAppStore((s) => s.deviceId);
  const isOnline = useAppStore((s) => s.isOnline);
  const currentRoute = useAppStore((s) => s.currentRoute);
  const segments = useAppStore((s) => s.segments);
  const reports = useAppStore((s) => s.reports);
  const userPosition = useAppStore((s) => s.userPosition);

  const setCurrentRoute = useAppStore((s) => s.setCurrentRoute);
  const setSegments = useAppStore((s) => s.setSegments);
  const setReports = useAppStore((s) => s.setReports);
  const pushToast = useToastStore((s) => s.pushToast);

  const [fromText, setFromText] = useState('Vijayawada');
  const [toText, setToText] = useState('Hyderabad');
  const [loadingRoute, setLoadingRoute] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [savingPack, setSavingPack] = useState(false);
  const [savedPack, setSavedPack] = useState<RoutePack | null>(null);
  const [pois, setPois] = useState<Poi[]>([]);
  const [emergencyNumbers, setEmergencyNumbers] = useState<EmergencyNumbers | null>(null);
  const [meta, setMeta] = useState<{ fetchedAt: string | null; stale: boolean }>({
    fetchedAt: null,
    stale: false,
  });
  const [tilesFailed, setTilesFailed] = useState(false);

  useEffect(() => {
    void loadRoutePack().then((pack) => {
      if (pack) {
        setSavedPack(pack);
        if (!isOnline && !currentRoute) {
          setCurrentRoute(pack.route);
          setSegments(pack.segments);
          setReports(pack.reports);
          setPois(pack.pois);
          setEmergencyNumbers(pack.emergencyNumbers);
          setMeta({ fetchedAt: pack.segments_fetched_at, stale: true });
        }
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadRoute = useCallback(
    async (originQuery: string, destQuery: string) => {
      setLoadingRoute(true);
      setRouteError(null);
      setTilesFailed(false);
      try {
        const [fromRes, toRes] = await Promise.all([
          provider.geocode(originQuery),
          provider.geocode(destQuery),
        ]);
        const fromPlace = fromRes.data[0] ?? {
          name: 'Vijayawada',
          lat: DEMO_ROUTE.from.lat,
          lon: DEMO_ROUTE.from.lon,
          country_code: 'IN',
        };
        const toPlace = toRes.data[0] ?? {
          name: 'Hyderabad',
          lat: DEMO_ROUTE.to.lat,
          lon: DEMO_ROUTE.to.lon,
          country_code: 'IN',
        };

        const route = await provider.createRoute(
          { lat: fromPlace.lat, lon: fromPlace.lon },
          { lat: toPlace.lat, lon: toPlace.lon },
        );
        const enrichedRoute = {
          ...route,
          country_code: route.country_code ?? fromPlace.country_code ?? 'IN',
        };
        setCurrentRoute(enrichedRoute);

        const [segRes, poiRes, emergencyRes, repRes] = await Promise.all([
          provider.getRouteSegments(enrichedRoute.route_id),
          provider.getPois({
            lat: fromPlace.lat,
            lon: fromPlace.lon,
            radius_km: 300,
            types: ['hospital', 'clinic', 'fuel', 'rest_area', 'services', 'police'],
          }),
          provider.getEmergencyNumbers(enrichedRoute.country_code ?? 'IN'),
          provider.getReports({
            min_lat: Math.min(fromPlace.lat, toPlace.lat) - 1,
            min_lon: Math.min(fromPlace.lon, toPlace.lon) - 1,
            max_lat: Math.max(fromPlace.lat, toPlace.lat) + 1,
            max_lon: Math.max(fromPlace.lon, toPlace.lon) + 1,
          }),
        ]);

        setSegments(segRes.data);
        setPois(poiRes.data);
        setEmergencyNumbers(emergencyRes.data);
        setReports(repRes.data);
        setMeta({ fetchedAt: segRes.fetched_at, stale: segRes.stale });
      } catch {
        const pack = await loadRoutePack();
        if (pack) {
          setCurrentRoute(pack.route);
          setSegments(pack.segments);
          setReports(pack.reports);
          setPois(pack.pois);
          setEmergencyNumbers(pack.emergencyNumbers);
          setMeta({ fetchedAt: pack.segments_fetched_at, stale: true });
          pushToast({
            title: 'Loaded offline Route Pack',
            description: `Data from ${formatSavedTime(pack.saved_at)}`,
            variant: 'warning',
          });
        } else {
          setRouteError('Could not load route from backend.');
          pushToast({
            title: 'Unable to load route',
            description: 'Check connection or switch to DEMO mode.',
            variant: 'error',
          });
        }
      } finally {
        setLoadingRoute(false);
      }
    },
    [provider, pushToast, setCurrentRoute, setReports, setSegments],
  );

  // Auto-load demo route when entering "/" in demo mode
  useEffect(() => {
    if (mode === 'demo' && !currentRoute) {
      void loadRoute('Vijayawada', 'Hyderabad');
    }
  }, [currentRoute, loadRoute, mode]);

  const handleSaveForOffline = async () => {
    if (!currentRoute) {
      pushToast({
        title: 'Plan a route first',
        description: 'Load a route before saving an offline pack.',
        variant: 'warning',
      });
      return;
    }
    setSavingPack(true);
    try {
      const fallbackEmergency: EmergencyNumbers = emergencyNumbers ?? {
        general: '112',
        police: '100',
        ambulance: '108',
        fire: '101',
        highway_helpline: '1033',
      };
      const pack = await saveRoutePack({
        route: currentRoute,
        segments,
        segments_fetched_at: meta.fetchedAt ?? new Date().toISOString(),
        pois,
        emergencyNumbers: fallbackEmergency,
        reports,
      });
      setSavedPack(pack);
      pushToast({
        title: `Saved for offline (${formatPackBytes(pack.sizeBytes)})`,
        description: `Saved ${formatSavedTime(pack.saved_at)}`,
        variant: 'success',
      });
    } finally {
      setSavingPack(false);
    }
  };

  const handleConfirmReport = async (reportId: string) => {
    const updated = await provider.confirmReport(reportId, deviceId);
    setReports(reports.map((r) => (r.id === reportId ? updated : r)));
  };

  const showOfflineSvg = !isOnline || tilesFailed;
  const center: [number, number] = currentRoute
    ? [
        (currentRoute.from.lat + currentRoute.to.lat) / 2,
        (currentRoute.from.lon + currentRoute.to.lon) / 2,
      ]
    : [16.95, 79.55];

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-burnt">Plan Trip</h1>
          <p className="mt-1 text-sm text-burnt/85">
            Inspect 2 km visibility segments, advisory speeds, and save an offline Route Pack before
            entering fog corridors.
          </p>
        </div>
        <DataAge fetchedAt={meta.fetchedAt} stale={meta.stale} />
      </header>

      {/* Route search & actions */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void loadRoute(fromText, toText);
        }}
        className="grid gap-3 rounded-2xl border border-burnt/60 bg-concrete p-4 sm:grid-cols-12"
      >
        <div className="sm:col-span-4">
          <label htmlFor="plan-from" className="block text-xs font-bold text-burnt">
            Origin
          </label>
          <input
            id="plan-from"
            type="text"
            value={fromText}
            onChange={(e) => setFromText(e.target.value)}
            required
            className="mt-1 min-h-[44px] w-full rounded-xl border border-burnt bg-concrete px-3 py-2 text-sm text-burnt placeholder:text-burnt/70"
          />
        </div>

        <div className="sm:col-span-4">
          <label htmlFor="plan-to" className="block text-xs font-bold text-burnt">
            Destination
          </label>
          <input
            id="plan-to"
            type="text"
            value={toText}
            onChange={(e) => setToText(e.target.value)}
            required
            className="mt-1 min-h-[44px] w-full rounded-xl border border-burnt bg-concrete px-3 py-2 text-sm text-burnt placeholder:text-burnt/70"
          />
        </div>

        <div className="flex items-end gap-2 sm:col-span-4">
          <button
            type="submit"
            disabled={loadingRoute}
            data-testid="plan-route-btn"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-burnt px-4 py-2 text-sm font-extrabold text-sage hover:bg-burnt/85 disabled:bg-concrete/60 disabled:text-burnt/50"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>{loadingRoute ? 'Loading…' : 'Check route'}</span>
          </button>

          <Link
            to="/drive"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-burnt bg-sage px-4 py-2 text-sm font-extrabold text-burnt hover:bg-sage/80"
          >
            <Navigation className="h-4 w-4" aria-hidden="true" />
            <span>Drive</span>
          </Link>
        </div>
      </form>

      {routeError ? (
        <ApiErrorBanner message={routeError} onRetry={() => void loadRoute(fromText, toText)} />
      ) : null}

      {/* Save for offline bar */}
      <section
        aria-label="Offline route pack"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-burnt/60 bg-concrete p-4"
      >
        <div>
          <h2 className="text-sm font-extrabold text-burnt">Offline Route Pack</h2>
          {savedPack ? (
            <p data-testid="saved-pack-meta" className="text-xs text-burnt/85">
              Saved {formatSavedTime(savedPack.saved_at)} ·{' '}
              <strong>{formatPackBytes(savedPack.sizeBytes)}</strong> ({savedPack.segments.length}{' '}
              segments · {savedPack.pois.length} POIs within 5 km)
            </p>
          ) : (
            <p className="text-xs text-burnt">
              Saves geometry, segment visibility, 5 km corridor POIs, emergency numbers, and reports
              to IndexedDB.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleSaveForOffline()}
          disabled={savingPack || !currentRoute}
          data-testid="save-offline-btn"
          className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-burnt bg-burnt px-4 py-2 text-sm font-extrabold text-sage hover:bg-burnt/85 disabled:border-concrete disabled:bg-concrete/60 disabled:text-burnt/50"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>{savingPack ? 'Saving…' : 'Save for offline'}</span>
        </button>
      </section>

      {/* Map or Offline SVG fallback */}
      {showOfflineSvg ? (
        <OfflineRouteSvg route={currentRoute} segments={segments} reports={reports} />
      ) : (
        <div
          data-testid="plan-trip-map"
          className="h-80 w-full overflow-hidden rounded-2xl border border-burnt/60 bg-concrete sm:h-96"
        >
          <MapContainer center={center} zoom={8} className="h-full w-full" scrollWheelZoom={false}>
            <TileLayer
              attribution="&copy; OpenStreetMap contributors"
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              eventHandlers={{
                tileerror: () => {
                  if (!navigator.onLine) {
                    setTilesFailed(true);
                  }
                },
              }}
            />

            {segments.map((seg) => {
              if (seg.coordinates.length < 2) return null;
              const token = FOG_LEVEL_TOKENS[seg.level];
              return (
                <Polyline
                  key={seg.segment_id}
                  positions={seg.coordinates}
                  pathOptions={{
                    color: token.color,
                    weight: 7,
                    opacity: 0.95,
                    dashArray: token.dashArray,
                  }}
                >
                  <Tooltip sticky>
                    <span className="text-xs font-bold text-burnt">
                      {token.label}
                      {seg.visibility_m !== null ? ` (~${seg.visibility_m} m)` : ''}
                      {seg.advisory_speed_kmh ? ` · Advisory ${seg.advisory_speed_kmh} km/h` : ''}
                    </span>
                  </Tooltip>
                </Polyline>
              );
            })}

            <ReportsMapLayer
              reports={reports}
              currentDeviceId={deviceId}
              userPosition={userPosition}
              confirmedByMeIds={new Set()}
              onConfirmReport={handleConfirmReport}
            />
          </MapContainer>
        </div>
      )}

      <FogLegend />
    </div>
  );
}
