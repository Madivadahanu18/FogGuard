import { AlertTriangle } from 'lucide-react';
import { FogLegend } from '@/components/FogLegend';

const DATA_SOURCES = [
  {
    name: 'OpenStreetMap',
    license: 'ODbL — © OpenStreetMap contributors',
    details: 'Street map tiles and road network features.',
  },
  {
    name: 'Open-Meteo Weather Forecast API',
    license: 'CC BY 4.0',
    details: 'Hourly visibility, temperature, dew point, relative humidity, and wind forecasts.',
  },
  {
    name: 'OSRM (router.project-osrm.org)',
    license: 'BSD-2-Clause / ODbL map data',
    details: 'Corridor routing geometry and distance segmentation.',
  },
  {
    name: 'Overpass API',
    license: 'ODbL — © OpenStreetMap contributors',
    details: 'Off-road fuel plazas, rest areas, services, hospitals, clinics, and police stations.',
  },
  {
    name: 'aviationweather.gov (NOAA METAR)',
    license: 'Public Domain (U.S. Government)',
    details: 'Measured airport surface visibility observations near highway corridors.',
  },
];

const ADVISORY_SPEED_TABLE = [
  { visibility: '< 50 m', level: 'Very dense fog', advisory: '25 km/h' },
  { visibility: '50–99 m', level: 'Dense fog', advisory: '35 km/h' },
  { visibility: '100–199 m', level: 'Dense fog', advisory: '60 km/h' },
  { visibility: '200–499 m', level: 'Moderate fog', advisory: '80 km/h' },
  { visibility: '500–999 m', level: 'Mist', advisory: 'Use posted limit' },
  { visibility: '≥ 1000 m', level: 'No fog reported', advisory: 'Use posted limit' },
];

export function AboutPage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <header className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
        <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          About FogGuard
        </h1>
        <p className="mt-2 text-sm text-slate-200 sm:text-base">
          Winter fog drops highway visibility below stopping distance within minutes, turning
          unexpected stopped traffic into multi-vehicle pileups and delaying emergency response.
          FogGuard does not predict accidents — it helps drivers anticipate low-visibility segments,
          locate verified off-road stopping plazas, report hazards anonymously, and reach trauma
          care faster.
        </p>
      </header>

      <div
        role="note"
        data-testid="about-advisory-disclaimer"
        className="flex items-start gap-3 rounded-2xl border-2 border-amber-400 bg-amber-950/70 p-4 text-sm font-extrabold text-amber-100"
      >
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
        <span>Advisory only — always follow road signs and police instructions.</span>
      </div>

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="text-base font-extrabold text-white">
          How Fog Levels &amp; Advisory Speeds Are Calculated
        </h2>
        <p className="mt-2 text-sm text-slate-300">
          Routes are split into ~2 km segments combining Open-Meteo hourly visibility, nearby METAR
          observations, and confirmed driver reports. Visibility bands follow IMD/WMO definitions,
          and advisory speeds ensure stopping distance (reaction time 2.5 s + wet-road braking at
          friction 0.5) stays within 80% of measured visibility, rounded down and capped at 80 km/h
          below 500 m.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[420px] border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
                <th className="px-3 py-2">Visibility</th>
                <th className="px-3 py-2">Category</th>
                <th className="px-3 py-2">Advisory</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-slate-200">
              {ADVISORY_SPEED_TABLE.map((row) => (
                <tr key={row.visibility}>
                  <td className="px-3 py-2 font-mono">{row.visibility}</td>
                  <td className="px-3 py-2 font-semibold">{row.level}</td>
                  <td className="px-3 py-2 font-bold text-amber-300">{row.advisory}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <FogLegend />

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="text-base font-extrabold text-white">Data Sources &amp; Licences</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {DATA_SOURCES.map((source) => (
            <li
              key={source.name}
              className="rounded-xl border border-slate-800 bg-slate-950/75 p-4"
            >
              <div className="text-sm font-bold text-white">{source.name}</div>
              <div className="mt-0.5 text-xs font-semibold text-amber-300">{source.license}</div>
              <p className="mt-1.5 text-xs text-slate-300">{source.details}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="text-base font-extrabold text-white">AI Tools Used</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-300">
          <li>
            <strong>Antigravity (Google DeepMind)</strong> — agentic coding assistant used to build
            and verify the React TypeScript PWA, offline Workbox/IndexedDB layer, unit tests, and
            accessibility checks.
          </li>
          <li>
            <strong>On-device deterministic heuristics</strong> — Dark Channel Prior, RMS contrast,
            and Sobel edge density run locally inside a Web Worker; no cloud AI or image uploads are
            used.
          </li>
        </ul>
      </section>
    </div>
  );
}
