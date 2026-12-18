import { AlertTriangle } from 'lucide-react';
import { interpolateAlongRoute, buildRouteIndex } from '@/lib/geo/route';
import { FOG_LEVEL_TOKENS } from '@/styles/fogTokens';
import type { Report, RouteSummary, Segment } from '@/types/domain';

interface OfflineRouteSvgProps {
  route: RouteSummary | null;
  segments: Segment[];
  reports: Report[];
  title?: string;
}

export function OfflineRouteSvg({
  route,
  segments,
  reports,
  title = 'Offline SVG Route Corridor',
}: OfflineRouteSvgProps) {
  const geometry = route?.geometry ?? [];
  const allPoints: [number, number][] = [
    ...geometry,
    ...segments.flatMap((s) => s.coordinates),
    ...reports.map((r) => [r.lat, r.lon] as [number, number]),
  ];

  if (allPoints.length < 2) {
    return (
      <div className="rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center text-sm text-slate-300">
        No offline route geometry available.
      </div>
    );
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const [lat, lon] of allPoints) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  }

  const width = 640;
  const height = 240;
  const pad = 28;
  const latSpan = Math.max(0.01, maxLat - minLat);
  const lonSpan = Math.max(0.01, maxLon - minLon);

  const project = (lat: number, lon: number): [number, number] => {
    const x = pad + ((lon - minLon) / lonSpan) * (width - pad * 2);
    const y = height - pad - ((lat - minLat) / latSpan) * (height - pad * 2);
    return [Number(x.toFixed(1)), Number(y.toFixed(1))];
  };

  const toPointsAttr = (coords: [number, number][]) =>
    coords.map(([lat, lon]) => project(lat, lon).join(',')).join(' ');

  const routeIdx = buildRouteIndex(geometry);
  const totalKm = route?.distance_km ?? routeIdx.totalKm;
  const kmMarkers: Array<{ km: number; x: number; y: number }> = [];
  if (geometry.length >= 2 && routeIdx.totalKm > 0) {
    const step = routeIdx.totalKm > 120 ? 50 : 10;
    for (let km = 0; km <= routeIdx.totalKm; km += step) {
      const pt = interpolateAlongRoute(geometry, km);
      const [x, y] = project(pt.lat, pt.lon);
      kmMarkers.push({
        km: Math.round((km / routeIdx.totalKm) * totalKm),
        x,
        y,
      });
    }
    const endPt = geometry[geometry.length - 1];
    const [endX, endY] = project(endPt[0], endPt[1]);
    kmMarkers.push({ km: Math.round(totalKm), x: endX, y: endY });
  }

  const hazardSegments = segments.filter(
    (s) => s.level !== 'none_reported' && s.level !== 'no_data',
  );

  return (
    <div
      data-testid="offline-route-svg"
      className="space-y-4 rounded-2xl border border-amber-500/50 bg-slate-900 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold uppercase tracking-wider text-amber-300">{title}</h3>
        <span className="text-xs text-slate-300">Map tiles offline — vector corridor view</span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Route fog segments vector diagram"
        className="h-56 w-full rounded-xl border border-slate-800 bg-slate-950"
      >
        {geometry.length >= 2 ? (
          <polyline
            fill="none"
            stroke="#334155"
            strokeWidth="8"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={toPointsAttr(geometry)}
          />
        ) : null}

        {segments.map((seg) => {
          if (seg.coordinates.length < 2) return null;
          const token = FOG_LEVEL_TOKENS[seg.level];
          return (
            <polyline
              key={seg.segment_id}
              fill="none"
              stroke={token.color}
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={token.dashArray}
              points={toPointsAttr(seg.coordinates)}
            />
          );
        })}

        {kmMarkers.map((m, idx) => (
          <g key={`${m.km}-${idx}`}>
            <circle cx={m.x} cy={m.y} r="4" fill="#F8FAFC" stroke="#0F172A" strokeWidth="1.5" />
            <text
              x={m.x}
              y={Math.max(14, m.y - 8)}
              textAnchor="middle"
              fill="#CBD5E1"
              fontSize="10"
              fontWeight="700"
            >
              {m.km} km
            </text>
          </g>
        ))}

        {reports
          .filter((r) => !r.dismissed)
          .map((report) => {
            const [rx, ry] = project(report.lat, report.lon);
            return (
              <g key={report.id}>
                <circle cx={rx} cy={ry} r="7" fill="#DC2626" stroke="#FFFFFF" strokeWidth="2" />
                <text
                  x={rx}
                  y={Math.min(height - 6, ry + 18)}
                  textAnchor="middle"
                  fill="#FCA5A5"
                  fontSize="10"
                  fontWeight="800"
                >
                  {report.type}
                </text>
              </g>
            );
          })}
      </svg>

      <div className="space-y-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
          Offline Hazard List ({hazardSegments.length} fog segments, {reports.length} reports)
        </h4>

        {hazardSegments.length === 0 && reports.length === 0 ? (
          <p className="text-sm text-slate-300">No fog reported along this saved route.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {reports
              .filter((r) => !r.dismissed)
              .map((r) => (
                <li
                  key={r.id}
                  className="flex items-start gap-2 rounded-xl border border-red-500/60 bg-red-950/40 px-3 py-2 text-xs text-red-100"
                >
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-red-300"
                    aria-hidden="true"
                  />
                  <div>
                    <strong className="uppercase">{r.type.replace('_', ' ')}</strong>
                    {typeof r.km_marker === 'number' ? ` at km ${r.km_marker}` : ''} ·{' '}
                    {r.confirmations} confirmations
                  </div>
                </li>
              ))}

            {hazardSegments.slice(0, 8).map((seg) => {
              const token = FOG_LEVEL_TOKENS[seg.level];
              return (
                <li
                  key={seg.segment_id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs"
                >
                  <span className="font-bold text-white">
                    {typeof seg.start_km === 'number' && typeof seg.end_km === 'number'
                      ? `km ${seg.start_km}–${seg.end_km}`
                      : `Segment ${seg.index + 1}`}{' '}
                    · {token.label}
                  </span>
                  <span className="text-amber-300">
                    {seg.advisory_speed_kmh
                      ? `Advisory ${seg.advisory_speed_kmh} km/h`
                      : token.visibilityRange}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
