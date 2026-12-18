import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import {
  AlertTriangle,
  BadgeCheck,
  Hospital,
  List,
  Map as MapIcon,
  Navigation,
  ParkingSquare,
  PhoneCall,
  Shield,
} from 'lucide-react';
import { DataAge } from '@/components/DataAge';
import { ApiErrorBanner } from '@/components/ApiErrorBanner';
import { EmergencyNumbersCard } from '@/features/nearby/EmergencyNumbersCard';
import { NearbyMap } from '@/features/nearby/NearbyMap';
import { OfflineRouteSvg } from '@/features/offline/OfflineRouteSvg';
import { loadRoutePack } from '@/features/offline/routePack';
import {
  detectCountryCode,
  enrichAndFilterPois,
  formatPoiDistance,
  type NearbyTab,
} from '@/features/nearby/nearbyUtils';
import { useProvider } from '@/lib/api';
import { DEMO_ROUTE } from '@/lib/api/demoFixtures';
import { useAppStore } from '@/store';
import type { EmergencyNumbers, Poi } from '@/types/domain';

interface NearbyPanelProps {
  compact?: boolean;
}

const TABS: Array<{ id: NearbyTab; label: string; icon: typeof Hospital }> = [
  { id: 'medical', label: 'Medical', icon: Hospital },
  { id: 'stops', label: 'Stop off-road', icon: ParkingSquare },
  { id: 'police', label: 'Police', icon: Shield },
];

export function NearbyPanel({ compact = false }: NearbyPanelProps) {
  const provider = useProvider();
  const mode = useAppStore((s) => s.mode);
  const isOnline = useAppStore((s) => s.isOnline);
  const currentRoute = useAppStore((s) => s.currentRoute);
  const segments = useAppStore((s) => s.segments);
  const reports = useAppStore((s) => s.reports);
  const userPosition = useAppStore((s) => s.userPosition);

  const [activeTab, setActiveTab] = useState<NearbyTab>('medical');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [pois, setPois] = useState<Poi[]>([]);
  const [emergencyNumbers, setEmergencyNumbers] = useState<EmergencyNumbers | null>(null);
  const [meta, setMeta] = useState<{ fetchedAt: string | null; stale: boolean }>({
    fetchedAt: null,
    stale: false,
  });
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const effectiveRoute = currentRoute ?? (mode === 'demo' ? DEMO_ROUTE : null);
  const countryCode = detectCountryCode(effectiveRoute);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);

    const anchor = userPosition ?? effectiveRoute?.from ?? DEMO_ROUTE.from;
    const radiusKm = effectiveRoute ? 300 : 25;

    async function loadNearby() {
      if (!isOnline && mode === 'live') {
        const pack = await loadRoutePack();
        if (pack && !cancelled) {
          setPois(pack.pois);
          setEmergencyNumbers(pack.emergencyNumbers);
          setMeta({ fetchedAt: pack.segments_fetched_at, stale: true });
          setLoading(false);
          return;
        }
      }

      try {
        const [poiRes, emergencyRes] = await Promise.all([
          provider.getPois({
            lat: anchor.lat,
            lon: anchor.lon,
            radius_km: radiusKm,
            types: ['hospital', 'clinic', 'fuel', 'rest_area', 'services', 'police'],
          }),
          provider.getEmergencyNumbers(countryCode),
        ]);
        if (cancelled) return;
        setPois(poiRes.data);
        setEmergencyNumbers(emergencyRes.data);
        setMeta({ fetchedAt: poiRes.fetched_at, stale: poiRes.stale });
      } catch (err) {
        const pack = await loadRoutePack();
        if (pack && !cancelled) {
          setPois(pack.pois);
          setEmergencyNumbers(pack.emergencyNumbers);
          setMeta({ fetchedAt: pack.segments_fetched_at, stale: true });
        } else if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to load nearby services.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadNearby();
    return () => {
      cancelled = true;
    };
  }, [countryCode, effectiveRoute, isOnline, mode, provider, userPosition]);

  const filteredItems = useMemo(() => {
    const items = enrichAndFilterPois(pois, {
      tab: activeTab,
      userPosition,
      routeGeometry: effectiveRoute?.geometry,
      corridorKm: 5,
      onlyAhead: compact && Boolean(effectiveRoute?.geometry),
    });
    return compact ? items.slice(0, 4) : items;
  }, [activeTab, compact, effectiveRoute?.geometry, pois, userPosition]);

  return (
    <div
      className="flex flex-col gap-4"
      data-testid={compact ? 'nearby-panel-compact' : 'nearby-panel'}
    >
      <EmergencyNumbersCard
        numbers={emergencyNumbers}
        countryCode={countryCode}
        fetchedAt={meta.fetchedAt}
        stale={meta.stale}
        compact={compact}
      />

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Nearby service categories"
            className="flex flex-wrap gap-2"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  data-testid={`nearby-tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={clsx(
                    'inline-flex min-h-[48px] items-center gap-2 rounded-xl border px-4 py-2 text-sm font-extrabold transition-colors',
                    selected
                      ? 'border-amber-400 bg-amber-400 text-slate-950'
                      : 'border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <DataAge fetchedAt={meta.fetchedAt} stale={meta.stale} />
            {!compact ? (
              <button
                type="button"
                onClick={() => setViewMode((v) => (v === 'list' ? 'map' : 'list'))}
                data-testid="nearby-map-toggle"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-bold text-slate-100 hover:bg-slate-800"
              >
                {viewMode === 'list' ? (
                  <>
                    <MapIcon className="h-4 w-4" aria-hidden="true" />
                    <span>Map view</span>
                  </>
                ) : (
                  <>
                    <List className="h-4 w-4" aria-hidden="true" />
                    <span>List view</span>
                  </>
                )}
              </button>
            ) : null}
          </div>
        </div>

        {activeTab === 'stops' ? (
          <div
            role="note"
            data-testid="stops-shoulder-warning"
            className="mt-3 flex items-start gap-2.5 rounded-xl border border-amber-500/60 bg-amber-950/60 px-3.5 py-2.5 text-xs font-semibold text-amber-100 sm:text-sm"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
            <span>
              Never stop on the road shoulder in fog. Use hazard lights only when stopped off the
              road.
            </span>
          </div>
        ) : null}

        {errorMessage ? (
          <div className="mt-3">
            <ApiErrorBanner message={errorMessage} />
          </div>
        ) : null}

        {loading ? (
          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center text-sm text-slate-300">
            Loading nearby services…
          </div>
        ) : viewMode === 'map' && !compact ? (
          <div className="mt-4">
            {!isOnline ? (
              <OfflineRouteSvg
                route={effectiveRoute}
                segments={segments}
                reports={reports}
                title="Offline Corridor (Tiles Unavailable)"
              />
            ) : (
              <NearbyMap
                items={filteredItems}
                activeTab={activeTab}
                userPosition={userPosition}
                routeGeometry={effectiveRoute?.geometry}
              />
            )}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center text-sm text-slate-300">
            No matching facilities found within the corridor.
          </div>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {filteredItems.map((item) => {
              const { poi } = item;
              return (
                <li
                  key={poi.id}
                  data-testid={`poi-card-${poi.id}`}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/85 p-4"
                >
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="text-base font-extrabold text-white">{poi.name}</h3>
                      <span
                        className={clsx(
                          'shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-bold',
                          poi.type === 'hospital' && poi.trauma_capable
                            ? 'border-red-400 bg-red-950/80 text-red-200'
                            : poi.type === 'clinic'
                              ? 'border-sky-400 bg-sky-950/80 text-sky-200'
                              : 'border-slate-600 bg-slate-800 text-slate-200',
                        )}
                      >
                        {item.categoryLabel}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                      <span className="font-semibold text-amber-300">
                        {formatPoiDistance(item.distanceKm)}
                      </span>
                      {item.side && item.side !== 'ON_ROUTE' ? (
                        <span>· {item.side} side</span>
                      ) : null}
                      {activeTab === 'stops' ? (
                        poi.verified === true ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/60 bg-emerald-950/80 px-2 py-0.5 font-bold text-emerald-200">
                            <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            Verified
                          </span>
                        ) : (
                          <span className="rounded-full border border-slate-600 bg-slate-800 px-2 py-0.5 font-semibold text-slate-300">
                            Unverified
                          </span>
                        )
                      ) : null}
                    </div>

                    {poi.address ? (
                      <p className="mt-1 text-xs text-slate-400">{poi.address}</p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <a
                      href={item.navigateUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-sky-500/70 bg-sky-600/20 px-3 py-2 text-xs font-extrabold text-sky-100 hover:bg-sky-600/35"
                    >
                      <Navigation className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Navigate</span>
                    </a>

                    {item.telUrl ? (
                      <a
                        href={item.telUrl}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-400/70 bg-emerald-600/25 px-3 py-2 text-xs font-extrabold text-emerald-100 hover:bg-emerald-600/40"
                      >
                        <PhoneCall className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Call</span>
                      </a>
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
