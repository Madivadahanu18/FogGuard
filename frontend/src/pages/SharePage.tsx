import { useCallback, useEffect, useState } from 'react';
import { Clock, MapPin, Navigation, RefreshCw } from 'lucide-react';
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { useParams } from 'react-router-dom';
import { DataAge } from '@/components/DataAge';
import { buildNavigateUrl } from '@/features/nearby/nearbyUtils';
import { formatUpdatedSecAgo } from '@/features/sos/sosUtils';
import { useProvider } from '@/lib/api';
import type { ShareLocation } from '@/types/domain';

function Recenter({ lat, lon }: { lat: number; lon: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lon], map.getZoom(), { animate: true });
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
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div>
          <span className="rounded-md border border-sky-500/50 bg-sky-950/70 px-2.5 py-0.5 font-mono text-xs text-sky-200">
            Live Location Share · {id}
          </span>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white">
            Shared Driver Location
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-sm text-amber-300">
            <span
              className="inline-flex items-center gap-1.5 font-bold"
              data-testid="share-sec-ago"
            >
              <Clock className="h-4 w-4" aria-hidden="true" />
              {formatUpdatedSecAgo(location?.updated_at, nowMs)}
            </span>
            {stale ? <DataAge fetchedAt={fetchedAt} stale={stale} /> : null}
          </div>
        </div>

        <button
          type="button"
          onClick={() => void fetchShare()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-xs font-bold text-slate-100 hover:bg-slate-800"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Refresh (auto 15 s)</span>
        </button>
      </header>

      {error ? (
        <div className="rounded-2xl border border-red-500 bg-red-950/60 p-4 text-sm text-red-100">
          {error}
        </div>
      ) : null}

      {location ? (
        <>
          <div
            data-testid="share-map"
            className="h-80 w-full overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 sm:h-[420px]"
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
              <Recenter lat={location.lat} lon={location.lon} />
              <CircleMarker
                center={[location.lat, location.lon]}
                radius={11}
                pathOptions={{
                  color: '#FFFFFF',
                  weight: 3,
                  fillColor: '#DC2626',
                  fillOpacity: 1,
                }}
              >
                <Tooltip permanent direction="top" offset={[0, -10]}>
                  <span className="text-xs font-bold text-slate-950">
                    Last location · {formatUpdatedSecAgo(location.updated_at, nowMs)}
                  </span>
                </Tooltip>
              </CircleMarker>
            </MapContainer>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 text-sm text-slate-200">
            <span className="inline-flex items-center gap-2 font-mono text-xs sm:text-sm">
              <MapPin className="h-4 w-4 text-red-400" aria-hidden="true" />
              {location.lat.toFixed(5)}, {location.lon.toFixed(5)}
            </span>
            <a
              href={buildNavigateUrl(location.lat, location.lon)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-sky-600"
            >
              <Navigation className="h-4 w-4" aria-hidden="true" />
              <span>Open in Google Maps</span>
            </a>
          </div>
        </>
      ) : !error ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-300">
          Loading shared coordinates…
        </div>
      ) : null}
    </div>
  );
}
