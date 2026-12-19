import { useMemo, useRef, useState } from 'react';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip } from 'react-leaflet';
import { InitialMapCenter, MapResizeObserver } from '@/components/MapStability';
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

const DEFAULT_CENTER: [number, number] = [16.91, 80.08];
const ROUTE_LINE_OPTIONS = { color: '#496344', weight: 4, opacity: 0.75 };
const USER_MARKER_OPTIONS = {
  color: '#F3F6EF',
  weight: 2,
  fillColor: '#496344',
  fillOpacity: 1,
};
const USER_TOOLTIP_OFFSET: [number, number] = [0, -8];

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

  // Capture initial center once so MapContainer never remounts or jumps on polling/GPS updates
  const initialCenterRef = useRef<[number, number]>(
    userPosition
      ? [userPosition.lat, userPosition.lon]
      : currentRoute?.from
        ? [currentRoute.from.lat, currentRoute.from.lon]
        : reports[0]
          ? [reports[0].lat, reports[0].lon]
          : DEFAULT_CENTER,
  );

  const anchorLat = userPosition?.lat ?? currentRoute?.from.lat ?? reports[0]?.lat ?? DEFAULT_CENTER[0];
  const anchorLon = userPosition?.lon ?? currentRoute?.from.lon ?? reports[0]?.lon ?? DEFAULT_CENTER[1];
  const hasRealAnchor = Boolean(userPosition || currentRoute?.from || reports[0]);

  const userCenter = useMemo<[number, number] | null>(
    () => (userPosition ? [userPosition.lat, userPosition.lon] : null),
    [userPosition],
  );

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

  return (
    <div
      data-testid="reports-map"
      className="relative h-80 w-full overflow-hidden rounded-xl border border-leaf/70 bg-linen shadow-sm sm:h-96"
    >
      <MapContainer
        center={initialCenterRef.current}
        zoom={10}
        className="h-full w-full"
        scrollWheelZoom={false}
      >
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
        <InitialMapCenter lat={anchorLat} lon={anchorLon} hasAnchor={hasRealAnchor} />

        {routeGeometry && routeGeometry.length >= 2 ? (
          <Polyline positions={routeGeometry} pathOptions={ROUTE_LINE_OPTIONS} />
        ) : null}

        {userCenter ? (
          <CircleMarker center={userCenter} radius={8} pathOptions={USER_MARKER_OPTIONS}>
            <Tooltip direction="top" offset={USER_TOOLTIP_OFFSET}>
              <span className="text-xs font-bold text-ink">Your location</span>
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
