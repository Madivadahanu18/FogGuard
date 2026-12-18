import { useEffect, useState } from 'react';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { OfflineRouteSvg } from '@/features/offline/OfflineRouteSvg';
import { ReportsMapLayer } from '@/features/reports/ReportsMapLayer';
import { useAppStore } from '@/store';
import type { LatLon, Report } from '@/types/domain';

interface ReportsMapProps {
  reports: Report[];
  currentDeviceId: string;
  userPosition: LatLon | null;
  routeGeometry?: [number, number][];
  confirmedByMeIds: ReadonlySet<string>;
  onConfirmReport: (reportId: string) => Promise<void>;
}

function RecenterOnPosition({ center }: { center: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, map.getZoom(), { animate: true });
  }, [center, map]);
  return null;
}

const DEFAULT_CENTER: [number, number] = [16.91, 80.08]; // NH65 corridor default

export function ReportsMap({
  reports,
  currentDeviceId,
  userPosition,
  routeGeometry,
  confirmedByMeIds,
  onConfirmReport,
}: ReportsMapProps) {
  const isOnline = useAppStore((s) => s.isOnline);
  const currentRoute = useAppStore((s) => s.currentRoute);
  const segments = useAppStore((s) => s.segments);
  const [tilesFailed, setTilesFailed] = useState(false);

  if (!isOnline || tilesFailed) {
    return (
      <OfflineRouteSvg
        route={currentRoute}
        segments={segments}
        reports={reports}
        title="Offline Hazard Corridor (Tiles Unavailable)"
      />
    );
  }

  const center: [number, number] = userPosition
    ? [userPosition.lat, userPosition.lon]
    : reports[0]
      ? [reports[0].lat, reports[0].lon]
      : DEFAULT_CENTER;

  return (
    <div
      data-testid="reports-map"
      className="h-80 w-full overflow-hidden rounded-2xl border border-burnt/60 bg-concrete sm:h-96"
    >
      <MapContainer center={center} zoom={10} className="h-full w-full" scrollWheelZoom={false}>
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
        <RecenterOnPosition center={center} />

        {routeGeometry && routeGeometry.length >= 2 ? (
          <Polyline
            positions={routeGeometry}
            pathOptions={{ color: '#CC5500', weight: 4, opacity: 0.75 }}
          />
        ) : null}

        {userPosition ? (
          <CircleMarker
            center={[userPosition.lat, userPosition.lon]}
            radius={8}
            pathOptions={{
              color: '#9CAF88',
              weight: 2,
              fillColor: '#CC5500',
              fillOpacity: 1,
            }}
          >
            <Tooltip direction="top" offset={[0, -8]}>
              <span className="text-xs font-bold text-burnt">Your location</span>
            </Tooltip>
          </CircleMarker>
        ) : null}

        <ReportsMapLayer
          reports={reports}
          currentDeviceId={currentDeviceId}
          userPosition={userPosition}
          confirmedByMeIds={confirmedByMeIds}
          onConfirmReport={onConfirmReport}
        />
      </MapContainer>
    </div>
  );
}
