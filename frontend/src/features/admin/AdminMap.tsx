import { useEffect, useState } from 'react';
import L from 'leaflet';
import 'leaflet.heat';
import { Flame } from 'lucide-react';
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { getReportStatus, type ReportStatus } from '@/features/admin/adminUtils';
import type { Report } from '@/types/domain';

interface AdminMapProps {
  reports: Report[];
}

const STATUS_COLORS: Record<ReportStatus, string> = {
  confirmed: '#16A34A',
  unconfirmed: '#EAB308',
  dismissed: '#64748B',
};

function HeatmapOverlay({ reports, enabled }: { reports: Report[]; enabled: boolean }) {
  const map = useMap();

  useEffect(() => {
    if (!enabled || reports.length === 0) {
      return;
    }

    const points: Array<[number, number, number]> = reports.map((r) => [
      r.lat,
      r.lon,
      Math.min(1, 0.35 + r.confirmations * 0.2),
    ]);

    const heat = L.heatLayer(points, {
      radius: 28,
      blur: 20,
      maxZoom: 14,
    });
    heat.addTo(map);

    return () => {
      map.removeLayer(heat);
    };
  }, [enabled, map, reports]);

  return null;
}

export function AdminMap({ reports }: AdminMapProps) {
  const [showHeatmap, setShowHeatmap] = useState(true);
  const center: [number, number] = reports[0] ? [reports[0].lat, reports[0].lon] : [16.95, 79.8];

  return (
    <section
      aria-label="Reports map and density heatmap"
      className="rounded-2xl border border-slate-800 bg-slate-900 p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-white">
            Corridor Reports Map
          </h2>
          <span className="inline-flex items-center gap-1 text-emerald-300">
            <span className="h-2.5 w-2.5 rounded-full bg-[#16A34A]" /> Confirmed
          </span>
          <span className="inline-flex items-center gap-1 text-yellow-300">
            <span className="h-2.5 w-2.5 rounded-full bg-[#EAB308]" /> Unconfirmed
          </span>
          <span className="inline-flex items-center gap-1 text-slate-400">
            <span className="h-2.5 w-2.5 rounded-full bg-[#64748B]" /> Dismissed
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowHeatmap((v) => !v)}
          data-testid="toggle-heatmap-btn"
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1 text-xs font-bold text-amber-300 hover:bg-slate-800"
        >
          <Flame className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Heatmap: {showHeatmap ? 'On' : 'Off'}</span>
        </button>
      </div>

      <div
        data-testid="admin-map"
        className="h-80 w-full overflow-hidden rounded-xl border border-slate-800 sm:h-96"
      >
        <MapContainer center={center} zoom={8} className="h-full w-full" scrollWheelZoom={false}>
          <TileLayer
            attribution="&copy; OpenStreetMap contributors"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <HeatmapOverlay reports={reports} enabled={showHeatmap} />

          {reports.map((report) => {
            const status = getReportStatus(report);
            return (
              <CircleMarker
                key={report.id}
                center={[report.lat, report.lon]}
                radius={8}
                pathOptions={{
                  color: '#FFFFFF',
                  weight: 2,
                  fillColor: STATUS_COLORS[status],
                  fillOpacity: 0.9,
                }}
              >
                <Tooltip direction="top" offset={[0, -8]}>
                  <span className="text-xs font-bold text-slate-950">
                    {report.type.replace('_', ' ')} · {status} ({report.confirmations})
                  </span>
                </Tooltip>
              </CircleMarker>
            );
          })}
        </MapContainer>
      </div>
    </section>
  );
}
