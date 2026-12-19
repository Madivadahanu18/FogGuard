import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, MapPin, Navigation, RefreshCw } from 'lucide-react';
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { useParams } from 'react-router-dom';
import { DataAge } from '@/components/DataAge';
import { MapResizeObserver } from '@/components/MapStability';
import { buildNavigateUrl } from '@/features/nearby/nearbyUtils';
import { formatUpdatedSecAgo } from '@/features/sos/sosUtils';
import { useProvider } from '@/lib/api';
import type { ShareLocation } from '@/types/domain';

function Recenter({ lat, lon }: { lat: number; lon: number }) {
  const map = useMap();
  const userMovedRef = useRef(false);

  useEffect(() => {
    const onUserMove = () => {
      userMovedRef.current = true;
    };
    map.on('dragstart', onUserMove);
    map.on('zoomstart', onUserMove);
    return () => {
      map.off('dragstart', onUserMove);
      map.off('zoomstart', onUserMove);
    };
  }, [map]);

  useEffect(() => {
    if (!userMovedRef.current) {
      map.setView([lat, lon], map.getZoom(), { animate: true });
    }
  }, [lat, lon, map]);
  return null;
}

export function SharePage() {
  const { id } = useParams<{ id: string }>();
  const provider = useProvider();

  const [location, setLocation] = useState<ShareLocation | null>(null);
  const [stale, setStale] = useState(false);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const fetchShare = useCallback(async () => {
    if (!id) return;
    try {
      const res = await provider.getShare(id);
      setLocation(res.data);
      setStale(res.stale);
      setFetchedAt(res.fetched_at);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load shared location.');
    }
  }, [id, provider]);

  useEffect(() => {
    void fetchShare();
    const refreshTimer = window.setInterval(() => {
      void fetchShare();
    }, 15_000);
    return () => window.clearInterval(refreshTimer);
  }, [fetchShare]);

  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4" data-testid="share-page">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-leaf/70 bg-card p-5 shadow-sm">
        <div>
          <span className="rounded-md border border-pine/30 bg-leaf/60 px-2.5 py-0.5 font-mono text-xs text-pine">
            Live Location Share · {id}
          </span>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-pine">
            Shared Driver Location
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-sm text-muted">
            <span
              className="inline-flex items-center gap-1.5 font-bold text-ink"
              data-testid="share-sec-ago"
            >
              <Clock className="h-4 w-4 text-pine" aria-hidden="true" />
              {formatUpdatedSecAgo(location?.updated_at, nowMs)}
            </span>
            {stale ? <DataAge fetchedAt={fetchedAt} stale={stale} /> : null}
          </div>
        </div>

        <button
          type="button"
          onClick={() => void fetchShare()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-pine/40 bg-canvas px-4 py-2 text-xs font-bold text-pine transition-colors hover:bg-leaf/50"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Refresh (auto 15 s)</span>
        </button>
      </header>

      {error ? (
        <div className="rounded-xl border-2 border-red-700 bg-card p-4 text-sm text-ink shadow-sm">
          {error}
        </div>
      ) : null}

      {location ? (
        <>
          <div
            data-testid="share-map"
            className="h-80 w-full overflow-hidden rounded-xl border border-leaf/70 bg-linen shadow-sm sm:h-[420px]"
          >
            <MapContainer
              center={[location.lat, location.lon]}
              zoom={13}
              className="h-full w-full"
              scrollWheelZoom={false}
            >
              <TileLayer
                attribution="&copy; OpenStreetMap contributors"
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <MapResizeObserver />
              <Recenter lat={location.lat} lon={location.lon} />
              <CircleMarker
                center={[location.lat, location.lon]}
                radius={11}
                pathOptions={{
                  color: '#F3F6EF',
                  weight: 3,
                  fillColor: '#DC2626',
                  fillOpacity: 1,
                }}
              >
                <Tooltip permanent direction="top" offset={[0, -10]}>
                  <span className="text-xs font-bold text-ink">
                    Last location · {formatUpdatedSecAgo(location.updated_at, nowMs)}
                  </span>
                </Tooltip>
              </CircleMarker>
            </MapContainer>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-leaf/70 bg-card p-4 text-sm text-ink shadow-sm">
            <span className="inline-flex items-center gap-2 font-mono text-xs sm:text-sm">
              <MapPin className="h-4 w-4 text-red-600" aria-hidden="true" />
              {location.lat.toFixed(5)}, {location.lon.toFixed(5)}
            </span>
            <a
              href={buildNavigateUrl(location.lat, location.lon)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-moss px-4 py-2 text-xs font-extrabold text-ink transition-colors hover:bg-pine hover:text-canvas"
            >
              <Navigation className="h-4 w-4" aria-hidden="true" />
              <span>Open in Google Maps</span>
            </a>
          </div>
        </>
      ) : !error ? (
        <div className="rounded-xl border border-linen bg-card p-8 text-center text-sm text-muted">
          Loading shared coordinates…
        </div>
      ) : null}
    </div>
  );
}
