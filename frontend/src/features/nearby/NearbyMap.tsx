import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, Tooltip } from 'react-leaflet';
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
  return '#CC5500';
}

export function NearbyMap({ items, activeTab, userPosition, routeGeometry }: NearbyMapProps) {
  const center: [number, number] = userPosition
    ? [userPosition.lat, userPosition.lon]
    : items[0]
      ? [items[0].poi.lat, items[0].poi.lon]
      : DEFAULT_CENTER;

  return (
    <div
      data-testid="nearby-map"
      className="h-80 w-full overflow-hidden rounded-2xl border border-burnt/60 bg-concrete sm:h-96"
    >
      <MapContainer center={center} zoom={9} className="h-full w-full" scrollWheelZoom={false}>
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {routeGeometry && routeGeometry.length >= 2 ? (
          <Polyline
            positions={routeGeometry}
            pathOptions={{ color: '#CC5500', weight: 4, opacity: 0.7 }}
          />
        ) : null}

        {userPosition ? (
          <CircleMarker
            center={[userPosition.lat, userPosition.lon]}
            radius={8}
            pathOptions={{ color: '#9CAF88', weight: 2, fillColor: '#CC5500', fillOpacity: 1 }}
          >
            <Tooltip direction="top" offset={[0, -8]}>
              <span className="text-xs font-bold text-burnt">Your location</span>
            </Tooltip>
          </CircleMarker>
        ) : null}

        {items.map((item) => (
          <CircleMarker
            key={item.poi.id}
            center={[item.poi.lat, item.poi.lon]}
            radius={9}
            pathOptions={{
              color: '#9CAF88',
              weight: 2,
              fillColor: markerColor(item, activeTab),
              fillOpacity: 0.92,
            }}
          >
            <Tooltip direction="top" offset={[0, -8]}>
              <span className="text-xs font-bold text-burnt">
                {item.poi.name} · {formatPoiDistance(item.distanceKm)}
              </span>
            </Tooltip>

            <Popup>
              <div className="min-w-[190px] space-y-2 text-burnt">
                <div className="text-sm font-extrabold">{item.poi.name}</div>
                <div className="text-xs font-semibold text-burnt/85">
                  {item.categoryLabel} · {formatPoiDistance(item.distanceKm)}
                  {item.side && item.side !== 'ON_ROUTE' ? ` · ${item.side}` : ''}
                </div>
                {activeTab === 'stops' ? (
                  <div className="text-xs font-bold">
                    {item.poi.verified === true ? 'Verified' : 'Unverified'}
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <a
                    href={item.navigateUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg bg-burnt px-2.5 py-1.5 text-xs font-bold text-sage hover:bg-burnt/85"
                  >
                    Navigate
                  </a>
                  {item.telUrl ? (
                    <a
                      href={item.telUrl}
                      className="rounded-lg border border-burnt bg-sage px-2.5 py-1.5 text-xs font-bold text-burnt hover:bg-sage/80"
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
