import clsx from 'clsx';
import { PhoneCall } from 'lucide-react';
import { DataAge } from '@/components/DataAge';
import { buildTelUrl } from '@/features/nearby/nearbyUtils';
import type { EmergencyNumbers } from '@/types/domain';

interface EmergencyNumbersCardProps {
  numbers: EmergencyNumbers | null;
  countryCode: string;
  fetchedAt?: string | null;
  stale?: boolean;
  compact?: boolean;
}

export function EmergencyNumbersCard({
  numbers,
  countryCode,
  fetchedAt,
  stale = false,
  compact = false,
}: EmergencyNumbersCardProps) {
  if (!numbers) {
    return null;
  }

  const entries: Array<{ label: string; number: string; primary?: boolean }> = [
    { label: 'General SOS', number: numbers.general, primary: true },
    { label: 'Police', number: numbers.police },
    { label: 'Ambulance', number: numbers.ambulance },
    { label: 'Fire', number: numbers.fire },
    ...(numbers.highway_helpline
      ? [{ label: 'Highway Helpline', number: numbers.highway_helpline, primary: true }]
      : []),
  ];

  return (
    <section
      aria-label={`Emergency numbers for ${countryCode}`}
      data-testid="emergency-numbers-card"
      className="rounded-2xl border border-red-500/50 bg-slate-900 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-red-300">
          Emergency Numbers ({countryCode})
        </h2>
        <DataAge fetchedAt={fetchedAt} stale={stale} />
      </div>

      <div
        className={clsx(
          'mt-3 grid gap-2.5',
          compact ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5',
        )}
      >
        {entries.map((entry) => {
          const href = buildTelUrl(entry.number) ?? `tel:${entry.number}`;
          return (
            <a
              key={`${entry.label}-${entry.number}`}
              href={href}
              data-testid={`tel-btn-${entry.label.toLowerCase().replace(/\s+/g, '-')}`}
              className={clsx(
                'flex min-h-[56px] flex-col items-center justify-center rounded-xl border-2 px-3 py-2 text-center transition-colors',
                entry.primary
                  ? 'border-red-300 bg-red-600 text-white hover:bg-red-500'
                  : 'border-slate-700 bg-slate-950 text-slate-100 hover:border-red-400 hover:bg-slate-800',
              )}
            >
              <span className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wide">
                <PhoneCall className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {entry.label}
              </span>
              <span className="mt-0.5 text-lg font-black tabular-nums">{entry.number}</span>
            </a>
          );
        })}
      </div>
    </section>
  );
}
