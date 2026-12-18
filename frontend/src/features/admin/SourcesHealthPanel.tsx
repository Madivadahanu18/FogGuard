import clsx from 'clsx';
import { Server } from 'lucide-react';
import { formatLastSuccess } from '@/features/admin/adminUtils';
import type { SourceHealthItem, SourceHealthStatus } from '@/types/domain';

interface SourcesHealthPanelProps {
  sources: SourceHealthItem[];
}

const STATUS_STYLE: Record<SourceHealthStatus, string> = {
  healthy: 'border-burnt bg-burnt text-sage',
  degraded: 'border-amber-600 bg-yellow-400 text-black',
  down: 'border-red-700 bg-red-600 text-white',
};

export function SourcesHealthPanel({ sources }: SourcesHealthPanelProps) {
  return (
    <section
      aria-label="Data sources health"
      data-testid="sources-health-panel"
      className="rounded-2xl border border-burnt/60 bg-concrete p-4"
    >
      <div className="mb-3 flex items-center gap-2">
        <Server className="h-4 w-4 text-burnt" aria-hidden="true" />
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-burnt">
          Data Sources Health
        </h2>
      </div>

      {sources.length === 0 ? (
        <p className="text-xs text-burnt/85">No health telemetry available.</p>
      ) : (
        <ul className="space-y-2.5">
          {sources.map((src) => (
            <li
              key={src.name}
              data-testid={`source-health-${src.name.toLowerCase()}`}
              className="rounded-xl border border-concrete bg-sage p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-burnt">{src.name}</span>
                <span
                  className={clsx(
                    'rounded-full border px-2.5 py-0.5 text-xs font-extrabold capitalize',
                    STATUS_STYLE[src.status],
                  )}
                >
                  {src.status}
                </span>
              </div>
              <div className="mt-1 text-xs font-medium text-burnt">
                {formatLastSuccess(src.last_success_at)}
              </div>
              {src.detail ? <p className="mt-0.5 text-xs text-burnt/85">{src.detail}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
