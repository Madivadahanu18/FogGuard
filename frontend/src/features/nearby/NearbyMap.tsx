import { useRef } from 'react';
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, Tooltip } from 'react-leaflet';
import { InitialMapCenter, MapResizeObserver } from '@/components/MapStability';
import { formatPoiDistance, type EnrichedPoi, type NearbyTab } from '@/features/nearby/nearbyUtils';
import type { LatLon } from '@/types/domain';

interface NearbyMapProps {
  items: EnrichedPoi[];
  activeTab: NearbyTab;
  userPosition: LatLon | null;
  routeGeometry?: [number, number][];
}

const DEFAULT_CENTER: [number, number] = [16.91, 80.08];

function markerColor(item: EnrichedPoi, tab: NearbyTab): string {
  if (tab === 'medical') {
    return item.poi.trauma_capable ? '#DC2626' : '#F97316';
  }
  if (tab === 'stops') {
    return item.poi.verified ? '#16A34A' : '#EAB308';
  }
  return '#496344';
}

export function NearbyMap({ items, activeTab, userPosition, routeGeometry }: NearbyMapProps) {
  const initialCenterRef = useRef<[number, number]>(
    userPosition
      ? [userPosition.lat, userPosition.lon]
      : items[0]
        ? [items[0].poi.lat, items[0].poi.lon]
        : DEFAULT_CENTER,
  );
  const anchorLat = userPosition?.lat ?? items[0]?.poi.lat ?? DEFAULT_CENTER[0];
  const anchorLon = userPosition?.lon ?? items[0]?.poi.lon ?? DEFAULT_CENTER[1];
  const hasRealAnchor = Boolean(userPosition || items[0]);

  return (
    <div
      data-testid="nearby-map"
      className="h-80 w-full overflow-hidden rounded-xl border border-leaf/70 bg-card shadow-sm sm:h-96"
    >
      <MapContainer center={initialCenterRef.current} zoom={9} className="h-full w-full" scrollWheelZoom={false}>
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapResizeObserver />
        <InitialMapCenter lat={anchorLat} lon={anchorLon} hasAnchor={hasRealAnchor} />

        {routeGeometry && routeGeometry.length >= 2 ? (
          <Polyline
            positions={routeGeometry}
            pathOptions={{ color: '#496344', weight: 4, opacity: 0.7 }}
          />
        ) : null}

        {userPosition ? (
          <CircleMarker
            center={[userPosition.lat, userPosition.lon]}
            radius={8}
            pathOptions={{ color: '#F3F6EF', weight: 2, fillColor: '#496344', fillOpacity: 1 }}
          >
            <Tooltip direction="top" offset={[0, -8]}>
              <span className="text-xs font-bold text-ink">Your location</span>
            </Tooltip>
          </CircleMarker>
        ) : null}

        {items.map((item) => (
          <CircleMarker
            key={item.poi.id}
            center={[item.poi.lat, item.poi.lon]}
            radius={9}
            pathOptions={{
              color: '#F3F6EF',
              weight: 2,
              fillColor: markerColor(item, activeTab),
              fillOpacity: 0.92,
            }}
          >
            <Tooltip direction="top" offset={[0, -8]}>
              <span className="text-xs font-bold text-ink">
                {item.poi.name} · {formatPoiDistance(item.distanceKm)}
              </span>
            </Tooltip>

            <Popup>
              <div className="min-w-[190px] space-y-2 text-ink">
                <div className="text-sm font-extrabold text-pine">{item.poi.name}</div>
                <div className="text-xs font-semibold text-muted">
                  {item.categoryLabel} · {formatPoiDistance(item.distanceKm)}
                  {item.side && item.side !== 'ON_ROUTE' ? ` · ${item.side}` : ''}
                </div>
                {activeTab === 'stops' ? (
                  <div className="text-xs font-bold text-pine">
                    {item.poi.verified === true ? 'Verified' : 'Unverified'}
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <a
                    href={item.navigateUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg bg-moss px-2.5 py-1.5 text-xs font-bold text-ink transition-colors hover:bg-pine hover:text-canvas"
                  >
                    Navigate
                  </a>
                  {item.telUrl ? (
                    <a
                      href={item.telUrl}
                      className="rounded-lg border border-pine/40 bg-canvas px-2.5 py-1.5 text-xs font-bold text-pine transition-colors hover:bg-leaf/50"
                    >
                      Call
                    </a>
                  ) : null}
                </div>
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
