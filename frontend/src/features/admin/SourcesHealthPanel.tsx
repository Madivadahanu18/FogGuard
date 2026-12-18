import clsx from 'clsx';
import { Server } from 'lucide-react';
import { formatLastSuccess } from '@/features/admin/adminUtils';
import type { SourceHealthItem, SourceHealthStatus } from '@/types/domain';

interface SourcesHealthPanelProps {
  sources: SourceHealthItem[];
}

const STATUS_STYLE: Record<SourceHealthStatus, string> = {
  healthy: 'border-emerald-400/60 bg-emerald-950/70 text-emerald-200',
  degraded: 'border-amber-400/70 bg-amber-950/80 text-amber-200',
  down: 'border-red-500 bg-red-950/80 text-red-200',
};

export function SourcesHealthPanel({ sources }: SourcesHealthPanelProps) {
  return (
    <section
      aria-label="Data sources health"
      data-testid="sources-health-panel"
      className="rounded-2xl border border-slate-800 bg-slate-900 p-4"
    >
      <div className="mb-3 flex items-center gap-2">
        <Server className="h-4 w-4 text-sky-400" aria-hidden="true" />
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-white">
          Data Sources Health
        </h2>
      </div>

      {sources.length === 0 ? (
        <p className="text-xs text-slate-400">No health telemetry available.</p>
      ) : (
        <ul className="space-y-2.5">
          {sources.map((src) => (
            <li
              key={src.name}
              data-testid={`source-health-${src.name.toLowerCase()}`}
              className="rounded-xl border border-slate-800 bg-slate-950/80 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-white">{src.name}</span>
                <span
                  className={clsx(
                    'rounded-full border px-2.5 py-0.5 text-xs font-extrabold capitalize',
                    STATUS_STYLE[src.status],
                  )}
                >
                  {src.status}
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-300">
                {formatLastSuccess(src.last_success_at)}
              </div>
              {src.detail ? <p className="mt-0.5 text-xs text-slate-400">{src.detail}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
