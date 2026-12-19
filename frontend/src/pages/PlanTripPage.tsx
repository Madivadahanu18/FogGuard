import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Download, Navigation, Search } from 'lucide-react';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { Link } from 'react-router-dom';
import { ApiErrorBanner } from '@/components/ApiErrorBanner';
import { DataAge } from '@/components/DataAge';
import { FogLegend } from '@/components/FogLegend';
import { MapResizeObserver } from '@/components/MapStability';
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
import { FOG_LEVEL_TOKENS } from '@/styles/fogTokens';
import { useAppStore, useToastStore } from '@/store';
import type { EmergencyNumbers, FogLevel, GeocodeResult, Poi, RouteSummary, Segment } from '@/types/domain';

const DEFAULT_INDIA_CENTER: [number, number] = [20.5937, 78.9629];
const EMPTY_CONFIRMED_SET: ReadonlySet<string> = new Set();

const SEVERITY_ORDER: Record<FogLevel, number> = {
  very_dense: 5,
  dense: 4,
  moderate: 3,
  mist: 2,
  none_reported: 1,
  no_data: 0,
};

function MapViewportController({
  route,
  segments,
}: {
  route: RouteSummary | null;
  segments: Segment[];
}) {
  const map = useMap();
  const lastFittedRouteIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!route) {
      lastFittedRouteIdRef.current = null;
      return;
    }
    if (lastFittedRouteIdRef.current === route.route_id) {
      return;
    }
    const points: [number, number][] = [];
    if (route.geometry && route.geometry.length > 0) {
      points.push(...route.geometry);
    }
    for (const seg of segments) {
      if (seg.coordinates.length > 0) {
        points.push(...seg.coordinates);
      }
    }
    points.push([route.from.lat, route.from.lon], [route.to.lat, route.to.lon]);

    if (points.length >= 2) {
      const bounds = L.latLngBounds(points);
      if (bounds.isValid()) {
        lastFittedRouteIdRef.current = route.route_id;
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 13 });
      }
    }
  }, [map, route, segments]);

  return null;
}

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

  const [fromText, setFromText] = useState(mode === 'demo' ? 'Vijayawada' : '');
  const [toText, setToText] = useState(mode === 'demo' ? 'Hyderabad' : '');
  const [fromCandidates, setFromCandidates] = useState<GeocodeResult[]>([]);
  const [toCandidates, setToCandidates] = useState<GeocodeResult[]>([]);
  const [selectedFrom, setSelectedFrom] = useState<GeocodeResult | null>(null);
  const [selectedTo, setSelectedTo] = useState<GeocodeResult | null>(null);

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

  // Reset local search candidates when switching between LIVE and DEMO modes
  useEffect(() => {
    setRouteError(null);
    setFromCandidates([]);
    setToCandidates([]);
    setSelectedFrom(null);
    setSelectedTo(null);
    setPois([]);
    setMeta({ fetchedAt: null, stale: false });
    if (mode === 'demo') {
      setFromText('Vijayawada');
      setToText('Hyderabad');
    } else if (fromText === 'Vijayawada' && toText === 'Hyderabad') {
      setFromText('');
      setToText('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const loadRoute = useCallback(
    async (
      originQuery: string,
      destQuery: string,
      overrideFrom?: GeocodeResult | null,
      overrideTo?: GeocodeResult | null,
    ) => {
      const cleanFrom = originQuery.trim();
      const cleanTo = destQuery.trim();
      if (cleanFrom.length < 2 || cleanTo.length < 2) {
        setRouteError('Please enter both an origin and destination (at least 2 characters each).');
        return;
      }

      setLoadingRoute(true);
      setRouteError(null);
      setTilesFailed(false);

      try {
        let fromPlace = overrideFrom ?? selectedFrom;
        if (!fromPlace) {
          const fromRes = await provider.geocode(cleanFrom);
          setFromCandidates(fromRes.data);
          if (fromRes.data.length === 0) {
            setCurrentRoute(null);
            setSegments([]);
            setReports([]);
            setPois([]);
            setRouteError(
              `Could not find origin "${cleanFrom}". Try adding district, state, or country.`,
            );
            return;
          }
          fromPlace = fromRes.data[0];
          setSelectedFrom(fromPlace);
        }

        let toPlace = overrideTo ?? selectedTo;
        if (!toPlace) {
          const toRes = await provider.geocode(cleanTo);
          setToCandidates(toRes.data);
          if (toRes.data.length === 0) {
            setCurrentRoute(null);
            setSegments([]);
            setReports([]);
            setPois([]);
            setRouteError(
              `Could not find destination "${cleanTo}". Try adding district, state, or country.`,
            );
            return;
          }
          toPlace = toRes.data[0];
          setSelectedTo(toPlace);
        }

        const route = await provider.createRoute(
          { lat: fromPlace.lat, lon: fromPlace.lon },
          { lat: toPlace.lat, lon: toPlace.lon },
        );
        const enrichedRoute: RouteSummary = {
          ...route,
          country_code: route.country_code ?? fromPlace.country_code ?? 'IN',
        };

        // Immediately replace previous route and clear outdated corridor layers
        setCurrentRoute(enrichedRoute);
        setSegments([]);
        setReports([]);
        setPois([]);

        const midLat = (fromPlace.lat + toPlace.lat) / 2;
        const midLon = (fromPlace.lon + toPlace.lon) / 2;

        const [segRes, poiResult, emergencyResult, repResult] = await Promise.all([
          provider.getRouteSegments(enrichedRoute.route_id).catch(() => null),
          provider
            .getPois({
              lat: midLat,
              lon: midLon,
              radius_km: 25,
              types: ['hospital', 'clinic', 'fuel', 'rest_area', 'services', 'police'],
            })
            .catch(() => null),
          provider
            .getEmergencyNumbers(enrichedRoute.country_code ?? 'IN')
            .catch(() => null),
          provider
            .getReports({
              min_lat: Math.min(fromPlace.lat, toPlace.lat) - 0.5,
              min_lon: Math.min(fromPlace.lon, toPlace.lon) - 0.5,
              max_lat: Math.max(fromPlace.lat, toPlace.lat) + 0.5,
              max_lon: Math.max(fromPlace.lon, toPlace.lon) + 0.5,
            })
            .catch(() => null),
        ]);

        if (segRes) {
          setSegments(segRes.data);
          setMeta({ fetchedAt: segRes.fetched_at, stale: segRes.stale });
        } else {
          setSegments([]);
          setMeta({ fetchedAt: new Date().toISOString(), stale: false });
          setRouteError('Route loaded, but live segment visibility updates are currently unavailable.');
        }

        if (poiResult) setPois(poiResult.data);
        if (emergencyResult) setEmergencyNumbers(emergencyResult.data);
        if (repResult) setReports(repResult.data);
      } catch (err) {
        if (!isOnline && mode === 'live') {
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
            return;
          }
        }

        setCurrentRoute(null);
        setSegments([]);
        setReports([]);
        setPois([]);
        const detail =
          err instanceof Error && err.message
            ? err.message
            : 'Could not generate route from backend.';
        setRouteError(detail);
        pushToast({
          title: 'Unable to load route',
          description: 'Verify locations or connection, or switch to DEMO mode.',
          variant: 'error',
        });
      } finally {
        setLoadingRoute(false);
      }
    },
    [
      isOnline,
      mode,
      provider,
      pushToast,
      selectedFrom,
      selectedTo,
      setCurrentRoute,
      setReports,
      setSegments,
    ],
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

  const handleConfirmReport = useCallback(
    async (reportId: string) => {
      const updated = await provider.confirmReport(reportId, deviceId);
      setReports(useAppStore.getState().reports.map((r) => (r.id === reportId ? updated : r)));
    },
    [deviceId, provider, setReports],
  );

  const worstSegment = useMemo(() => {
    if (segments.length === 0) return null;
    return segments.reduce((worst, seg) =>
      SEVERITY_ORDER[seg.level] > SEVERITY_ORDER[worst.level] ? seg : worst,
    );
  }, [segments]);

  const showOfflineSvg = !isOnline || tilesFailed;
  const initialCenterRef = useRef<[number, number]>(
    currentRoute
      ? [
          (currentRoute.from.lat + currentRoute.to.lat) / 2,
          (currentRoute.from.lon + currentRoute.to.lon) / 2,
        ]
      : DEFAULT_INDIA_CENTER,
  );

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-pine">Plan Trip</h1>
          <p className="mt-1 text-sm text-muted">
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
        className="grid gap-3 rounded-xl border border-leaf/70 bg-card p-4 shadow-sm sm:grid-cols-12"
      >
        <div className="sm:col-span-4">
          <label htmlFor="plan-from" className="block text-xs font-bold text-pine">
            Origin
          </label>
          <input
            id="plan-from"
            type="text"
            value={fromText}
            onChange={(e) => {
              setFromText(e.target.value);
              setSelectedFrom(null);
              setFromCandidates([]);
            }}
            placeholder="e.g. Chennai, Mumbai, Suryapet"
            required
            className="mt-1 min-h-[44px] w-full rounded-xl border border-moss/60 bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted"
          />
          {fromCandidates.length > 1 ? (
            <select
              aria-label="Select matching origin location"
              value={
                selectedFrom ? `${selectedFrom.lat},${selectedFrom.lon}` : ''
              }
              onChange={(e) => {
                const picked = fromCandidates.find(
                  (c) => `${c.lat},${c.lon}` === e.target.value,
                );
                if (picked) {
                  setSelectedFrom(picked);
                  setFromText(picked.name);
                  if (selectedTo || toText.trim().length >= 2) {
                    void loadRoute(picked.name, toText, picked, selectedTo);
                  }
                }
              }}
              className="mt-2 min-h-[40px] w-full rounded-xl border border-moss/60 bg-canvas px-2.5 py-1.5 text-xs font-semibold text-ink"
            >
              {fromCandidates.map((c) => (
                <option key={`${c.lat},${c.lon},${c.name}`} value={`${c.lat},${c.lon}`}>
                  {c.name} ({c.lat.toFixed(3)}, {c.lon.toFixed(3)})
                </option>
              ))}
            </select>
          ) : null}
        </div>

        <div className="sm:col-span-4">
          <label htmlFor="plan-to" className="block text-xs font-bold text-pine">
            Destination
          </label>
          <input
            id="plan-to"
            type="text"
            value={toText}
            onChange={(e) => {
              setToText(e.target.value);
              setSelectedTo(null);
              setToCandidates([]);
            }}
            placeholder="e.g. Bengaluru, Pune, Jaipur"
            required
            className="mt-1 min-h-[44px] w-full rounded-xl border border-moss/60 bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted"
          />
          {toCandidates.length > 1 ? (
            <select
              aria-label="Select matching destination location"
              value={selectedTo ? `${selectedTo.lat},${selectedTo.lon}` : ''}
              onChange={(e) => {
                const picked = toCandidates.find(
                  (c) => `${c.lat},${c.lon}` === e.target.value,
                );
                if (picked) {
                  setSelectedTo(picked);
                  setToText(picked.name);
                  if (selectedFrom || fromText.trim().length >= 2) {
                    void loadRoute(fromText, picked.name, selectedFrom, picked);
                  }
                }
              }}
              className="mt-2 min-h-[40px] w-full rounded-xl border border-moss/60 bg-canvas px-2.5 py-1.5 text-xs font-semibold text-ink"
            >
              {toCandidates.map((c) => (
                <option key={`${c.lat},${c.lon},${c.name}`} value={`${c.lat},${c.lon}`}>
                  {c.name} ({c.lat.toFixed(3)}, {c.lon.toFixed(3)})
                </option>
              ))}
            </select>
          ) : null}
        </div>

        <div className="flex items-end gap-2 sm:col-span-4">
          <button
            type="submit"
            disabled={loadingRoute}
            data-testid="plan-route-btn"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-moss px-4 py-2 text-sm font-extrabold text-ink shadow-sm transition-colors hover:bg-pine hover:text-canvas disabled:bg-linen disabled:text-muted/60"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>{loadingRoute ? 'Loading…' : 'Check route'}</span>
          </button>

          <Link
            to="/drive"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-pine/40 bg-canvas px-4 py-2 text-sm font-extrabold text-pine transition-colors hover:bg-leaf/50"
          >
            <Navigation className="h-4 w-4" aria-hidden="true" />
            <span>Drive</span>
          </Link>
        </div>
      </form>

      {routeError ? (
        <ApiErrorBanner message={routeError} onRetry={() => void loadRoute(fromText, toText)} />
      ) : null}

      {currentRoute ? (
        <section
          aria-label="Route summary"
          data-testid="route-summary-card"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-leaf/70 bg-card p-4 text-sm text-ink shadow-sm"
        >
          <div className="space-y-0.5">
            <div className="font-extrabold text-pine">
              {selectedFrom?.name ?? `${currentRoute.from.lat.toFixed(3)}, ${currentRoute.from.lon.toFixed(3)}`}{' '}
              →{' '}
              {selectedTo?.name ?? `${currentRoute.to.lat.toFixed(3)}, ${currentRoute.to.lon.toFixed(3)}`}
            </div>
            <div className="text-xs text-muted">
              Origin ({currentRoute.from.lat.toFixed(4)}, {currentRoute.from.lon.toFixed(4)}) ·
              Destination ({currentRoute.to.lat.toFixed(4)}, {currentRoute.to.lon.toFixed(4)})
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-pine">
            {currentRoute.distance_km !== undefined ? (
              <span>{currentRoute.distance_km} km</span>
            ) : null}
            {currentRoute.duration_min !== undefined ? (
              <span>~{Math.round(currentRoute.duration_min)} min</span>
            ) : null}
            <span>{segments.length} segments</span>
            {worstSegment ? (
              <span>
                Worst corridor condition: {FOG_LEVEL_TOKENS[worstSegment.level].label}
                {worstSegment.visibility_m !== null ? ` (~${worstSegment.visibility_m} m)` : ''}
                {worstSegment.advisory_speed_kmh
                  ? ` · Advisory ${worstSegment.advisory_speed_kmh} km/h`
                  : ''}
              </span>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Save for offline bar */}
      <section
        aria-label="Offline route pack"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-leaf bg-leaf/45 p-4 shadow-sm"
      >
        <div>
          <h2 className="text-sm font-extrabold text-pine">Offline Route Pack</h2>
          {savedPack ? (
            <p data-testid="saved-pack-meta" className="text-xs text-ink/80">
              Saved {formatSavedTime(savedPack.saved_at)} ·{' '}
              <strong className="text-ink">{formatPackBytes(savedPack.sizeBytes)}</strong> ({savedPack.segments.length}{' '}
              segments · {savedPack.pois.length} POIs within 5 km)
            </p>
          ) : (
            <p className="text-xs text-ink/80">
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
          className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-moss px-4 py-2 text-sm font-extrabold text-ink shadow-sm transition-colors hover:bg-pine hover:text-canvas disabled:bg-linen disabled:text-muted/60"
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
          className="h-80 w-full overflow-hidden rounded-xl border border-leaf/70 bg-linen shadow-sm sm:h-96"
        >
          <MapContainer center={initialCenterRef.current} zoom={5} className="h-full w-full" scrollWheelZoom={false}>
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

            <MapResizeObserver />
            <MapViewportController route={currentRoute} segments={segments} />

            {currentRoute?.geometry && currentRoute.geometry.length >= 2 ? (
              <Polyline
                key={`base-${currentRoute.route_id}`}
                positions={currentRoute.geometry}
                pathOptions={{
                  color: '#496344',
                  weight: 4,
                  opacity: segments.length > 0 ? 0.35 : 0.9,
                }}
              />
            ) : null}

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
                    <span className="text-xs font-bold text-ink">
                      {token.label}
                      {seg.visibility_m !== null ? ` (~${seg.visibility_m} m)` : ''}
                      {seg.advisory_speed_kmh ? ` · Advisory ${seg.advisory_speed_kmh} km/h` : ''}
                    </span>
                  </Tooltip>
                </Polyline>
              );
            })}

            {currentRoute ? (
              <>
                <CircleMarker
                  key={`from-${currentRoute.route_id}`}
                  center={[currentRoute.from.lat, currentRoute.from.lon]}
                  radius={9}
                  pathOptions={{ color: '#F3F6EF', weight: 2, fillColor: '#16A34A', fillOpacity: 1 }}
                >
                  <Tooltip>
                    <span className="text-xs font-bold text-ink">
                      Origin: {selectedFrom?.name ?? `${currentRoute.from.lat.toFixed(4)}, ${currentRoute.from.lon.toFixed(4)}`}
                    </span>
                  </Tooltip>
                </CircleMarker>

                <CircleMarker
                  key={`to-${currentRoute.route_id}`}
                  center={[currentRoute.to.lat, currentRoute.to.lon]}
                  radius={9}
                  pathOptions={{ color: '#F3F6EF', weight: 2, fillColor: '#DC2626', fillOpacity: 1 }}
                >
                  <Tooltip>
                    <span className="text-xs font-bold text-ink">
                      Destination: {selectedTo?.name ?? `${currentRoute.to.lat.toFixed(4)}, ${currentRoute.to.lon.toFixed(4)}`}
                    </span>
                  </Tooltip>
                </CircleMarker>
              </>
            ) : null}

            <ReportsMapLayer
              reports={reports}
              currentDeviceId={deviceId}
              userPosition={userPosition}
              confirmedByMeIds={EMPTY_CONFIRMED_SET}
              onConfirmReport={handleConfirmReport}
            />
          </MapContainer>
        </div>
      )}

      <FogLegend />
    </div>
  );
}
