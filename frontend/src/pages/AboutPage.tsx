import { FogLegend } from '@/components/FogLegend';
import { PagePlaceholder } from '@/components/PagePlaceholder';

const DATA_SOURCES = [
  {
    name: 'Open-Meteo Weather Forecast API',
    license: 'CC BY 4.0',
    details: 'Hourly visibility, temperature, dew point, relative humidity, and wind observations.',
  },
  {
    name: 'AviationWeather.gov Data API (NOAA)',
    license: 'Public Domain (U.S. Government)',
    details: 'Measured airport METAR visibility observations.',
  },
  {
    name: 'OpenStreetMap & Overpass API',
    license: 'ODbL — © OpenStreetMap contributors',
    details:
      'Map tiles, hospitals, clinics, police, fuel stations, rest areas, and service plazas.',
  },
  {
    name: 'OSRM & Nominatim',
    license: 'BSD-2-Clause / GPLv2 (OSM data ODbL)',
    details: 'Road routing geometry and place geocoding.',
  },
];

export function AboutPage() {
  return (
    <PagePlaceholder
      title="About, Data Sources & Licences"
      subtitle="Attribution, open-data licences, and AI tools used to build FogGuard."
      routeTag="ROUTE /about"
    >
      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
        <h2 className="text-base font-bold text-white">Data Sources &amp; Licences</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {DATA_SOURCES.map((source) => (
            <li
              key={source.name}
              className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"
            >
              <div className="text-sm font-semibold text-white">{source.name}</div>
              <div className="mt-0.5 text-xs font-medium text-amber-300">{source.license}</div>
              <p className="mt-1.5 text-xs text-slate-300">{source.details}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
        <h2 className="text-base font-bold text-white">AI Tools Used</h2>
        <p className="mt-1.5 text-sm text-slate-300">
          AI coding assistance was used during WinterHacks 2026 to scaffold TypeScript components,
          styling, and documentation; all visibility rules and advisory thresholds follow IMD/WMO
          references and deterministic calculations.
        </p>
      </section>

      <FogLegend />
    </PagePlaceholder>
  );
}
