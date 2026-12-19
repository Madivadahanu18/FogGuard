import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { HeatLayer, type HeatLatLng, type HeatLayerOptions } from 'leaflet.heat';
import { AlertTriangle, Flame } from 'lucide-react';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { FogLegend } from '@/components/FogLegend';
import { MapResizeObserver } from '@/components/MapStability';
import { getReportStatus, type ReportStatus } from '@/features/admin/adminUtils';
import { FOG_LEVEL_TOKENS } from '@/styles/fogTokens';
import type { Report, Segment } from '@/types/domain';

interface AdminMapProps {
  reports: Report[];
  segments?: Segment[];
}

const STATUS_COLORS: Record<ReportStatus, string> = {
  confirmed: '#16A34A',
  unconfirmed: '#EAB308',
  dismissed: '#9CA3AF',
};

const ADMIN_HEATMAP_OPTIONS: HeatLayerOptions = {
  radius: 28,
  blur: 20,
  maxZoom: 14,
  gradient: {
    0.2: '#C5D5BA',
    0.6: '#829B72',
    1.0: '#496344',
  },
};

function createHeatmapLayer(
  points: HeatLatLng[],
  options: HeatLayerOptions = ADMIN_HEATMAP_OPTIONS,
): L.Layer {
  if (typeof HeatLayer === 'function') {
    return new HeatLayer(points, options) as unknown as L.Layer;
  }
  const legacyLeaflet = L as unknown as {
    heatLayer?: (latlngs: HeatLatLng[], opts?: HeatLayerOptions) => L.Layer;
  };
  if (typeof legacyLeaflet.heatLayer === 'function') {
    return legacyLeaflet.heatLayer(points, options);
  }
  throw new Error('Leaflet heatmap plugin is unavailable.');
}

function HeatmapOverlay({
  reports,
  enabled,
  onErrorChange,
}: {
  reports: Report[];
  enabled: boolean;
  onErrorChange: (hasError: boolean) => void;
}) {
  const map = useMap();
  const [sizeTick, setSizeTick] = useState(0);

  const validPoints = useMemo<Array<[number, number, number]>>(
    () =>
      reports
        .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon))
        .map((r) => [r.lat, r.lon, Math.min(1, 0.35 + (Number(r.confirmations) || 0) * 0.2)]),
    [reports],
  );

  const pointsSignature = useMemo(
    () => validPoints.map(([lat, lon, w]) => `${lat.toFixed(4)},${lon.toFixed(4)}:${w.toFixed(2)}`).join('|'),
    [validPoints],
  );

  useEffect(() => {
    const onResize = () => {
      setSizeTick((tick) => tick + 1);
    };
    map.on('resize', onResize);
    return () => {
      map.off('resize', onResize);
    };
  }, [map]);

  useEffect(() => {
    if (!enabled) {
      onErrorChange(false);
      return;
    }
    if (validPoints.length === 0) {
      onErrorChange(false);
      return;
    }
    const size = map.getSize();
    if (size.x <= 0 || size.y <= 0 || typeof L === 'undefined' || !map.getPane('overlayPane')) {
      return;
    }

    let heat: L.Layer | null = null;
    try {
      heat = createHeatmapLayer(validPoints, ADMIN_HEATMAP_OPTIONS);
      heat.addTo(map);
      onErrorChange(false);
    } catch (err) {
      console.warn('Heatmap layer initialization failed; rendering map without heatmap:', err);
      onErrorChange(true);
      if (heat) {
        try {
          map.removeLayer(heat);
        } catch {
          // ignore cleanup failure
        }
      }
      return;
    }

    return () => {
      if (heat) {
        try {
          map.removeLayer(heat);
        } catch {
          // ignore cleanup failure during map unmount
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, map, pointsSignature, sizeTick]);

  return null;
}

function AdminBoundsController({
  reports,
  segments,
}: {
  reports: Report[];
  segments: Segment[];
}) {
  const map = useMap();
  const fittedSigRef = useRef<string>('');
  const userMovedRef = useRef(false);

  useEffect(() => {
    const markMoved = () => {
      userMovedRef.current = true;
    };
    map.on('dragstart', markMoved);
    map.on('zoomstart', markMoved);
    return () => {
      map.off('dragstart', markMoved);
      map.off('zoomstart', markMoved);
    };
  }, [map]);

  useEffect(() => {
    const coords: [number, number][] = [];
    for (const seg of segments) {
      for (const pt of seg.coordinates) {
        if (Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
          coords.push([pt[0], pt[1]]);
        }
      }
    }
    for (const r of reports) {
      if (Number.isFinite(r.lat) && Number.isFinite(r.lon)) {
        coords.push([r.lat, r.lon]);
      }
    }

    if (coords.length === 0) {
      fittedSigRef.current = '';
      userMovedRef.current = false;
      return;
    }

    const first = coords[0];
    const last = coords[coords.length - 1];
    const nextSig = `${coords.length}:${first[0].toFixed(3)},${first[1].toFixed(3)}:${last[0].toFixed(3)},${last[1].toFixed(3)}`;
    if (fittedSigRef.current === nextSig || userMovedRef.current) {
      return;
    }

    if (coords.length === 1) {
      fittedSigRef.current = nextSig;
      map.setView(coords[0], Math.max(map.getZoom(), 10), { animate: false });
      return;
    }

    const bounds = L.latLngBounds(coords);
    if (bounds.isValid()) {
      fittedSigRef.current = nextSig;
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 12, animate: false });
    }
  }, [map, reports, segments]);

  return null;
}

const DEFAULT_ADMIN_CENTER: [number, number] = [16.95, 79.8];

export function AdminMap({ reports, segments = [] }: AdminMapProps) {
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [heatmapError, setHeatmapError] = useState(false);
  const initialCenterRef = useRef<[number, number]>(
    reports[0] ? [reports[0].lat, reports[0].lon] : DEFAULT_ADMIN_CENTER,
  );

  return (
    <section
      aria-label="Reports map and density heatmap"
      className="rounded-xl border border-leaf/70 bg-card p-4 shadow-sm"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-pine">
            Corridor Reports Map
          </h2>
          <span className="inline-flex items-center gap-1 text-ink">
            <span className="h-2.5 w-2.5 rounded-full border border-ink/30 bg-[#16A34A]" />{' '}
            Confirmed
          </span>
          <span className="inline-flex items-center gap-1 text-ink">
            <span className="h-2.5 w-2.5 rounded-full border border-ink/30 bg-[#EAB308]" />{' '}
            Unconfirmed
          </span>
          <span className="inline-flex items-center gap-1 text-muted">
            <span className="h-2.5 w-2.5 rounded-full border border-ink/30 bg-[#9CA3AF]" />{' '}
            Dismissed
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {heatmapError ? (
            <span
              role="status"
              data-testid="heatmap-error-notice"
              className="inline-flex items-center gap-1 rounded-full border border-amber-600 bg-yellow-400 px-2.5 py-0.5 text-[11px] font-bold text-black"
            >
              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Heatmap unavailable — markers active</span>
            </span>
          ) : null}

          <button
            type="button"
            onClick={() => setShowHeatmap((v) => !v)}
            data-testid="toggle-heatmap-btn"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-pine/40 bg-canvas px-3 py-1 text-xs font-bold text-pine transition-colors hover:bg-leaf/50"
          >
            <Flame className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Heatmap: {showHeatmap ? 'On' : 'Off'}</span>
          </button>
        </div>
      </div>

      <div
        data-testid="admin-map"
        className="h-80 w-full overflow-hidden rounded-xl border border-leaf/70 sm:h-96"
      >
        <MapContainer center={initialCenterRef.current} zoom={8} className="h-full w-full" scrollWheelZoom={false}>
          <TileLayer
            attribution="&copy; OpenStreetMap contributors"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <MapResizeObserver />
          <AdminBoundsController reports={reports} segments={segments} />
          <HeatmapOverlay
            reports={reports}
            enabled={showHeatmap}
            onErrorChange={setHeatmapError}
          />

          {segments.map((seg) => {
            if (seg.coordinates.length < 2) {
              return null;
            }
            const token = FOG_LEVEL_TOKENS[seg.level];
            return (
              <Polyline
                key={seg.segment_id}
                positions={seg.coordinates}
                pathOptions={{
                  color: token.color,
                  weight: seg.level === 'very_dense' || seg.level === 'dense' ? 7 : 5,
                  opacity: 0.85,
                  dashArray: token.dashArray,
                }}
              >
                <Tooltip sticky>
                  <div className="space-y-0.5 text-xs">
                    <div className="font-bold text-ink">{token.label}</div>
                    <div>
                      Visibility:{' '}
                      {seg.visibility_m !== null ? `~${Math.round(seg.visibility_m)} m` : 'No data'}
                    </div>
                  </div>
                </Tooltip>
              </Polyline>
            );
          })}

          {reports.map((report) => {
            const status = getReportStatus(report);
            return (
              <CircleMarker
                key={report.id}
                center={[report.lat, report.lon]}
                radius={8}
                pathOptions={{
                  color: '#496344',
                  weight: 2,
                  fillColor: STATUS_COLORS[status],
                  fillOpacity: 0.9,
                }}
              >
                <Tooltip direction="top" offset={[0, -8]}>
                  <span className="text-xs font-bold text-ink">
                    {report.type.replace('_', ' ')} · {status} ({report.confirmations})
                  </span>
                </Tooltip>
              </CircleMarker>
            );
          })}
        </MapContainer>
      </div>

      {segments.length > 0 ? (
        <div className="mt-3">
          <FogLegend compact />
        </div>
      ) : null}
    </section>
  );
}
