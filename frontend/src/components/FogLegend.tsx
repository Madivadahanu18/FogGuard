import clsx from 'clsx';
import { FOG_LEVEL_ORDER, FOG_LEVEL_TOKENS } from '@/styles/fogTokens';

interface FogLegendProps {
  compact?: boolean;
  className?: string;
}

export function FogLegend({ compact = false, className }: FogLegendProps) {
  return (
    <section
      aria-label="Visibility and fog level legend"
      className={clsx('rounded-xl border border-burnt/60 bg-concrete p-4 text-burnt', className)}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-burnt">
          Visibility Levels (IMD / WMO)
        </h2>
        <span className="text-xs text-burnt/85">Colour + pattern + label</span>
      </div>

      <ul
        className={clsx('grid gap-2.5', compact ? 'grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3')}
      >
        {FOG_LEVEL_ORDER.map((level) => {
          const token = FOG_LEVEL_TOKENS[level];
          return (
            <li
              key={level}
              className="flex items-center gap-3 rounded-lg border border-concrete bg-sage px-3 py-2"
            >
              <span
                aria-hidden="true"
                className="h-4 w-4 shrink-0 rounded-sm border border-concrete"
                style={{ backgroundColor: token.color }}
              />
              <svg aria-hidden="true" className="h-3 w-10 shrink-0" viewBox="0 0 40 8" fill="none">
                <line
                  x1="0"
                  y1="4"
                  x2="40"
                  y2="4"
                  stroke={token.color}
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={token.dashArray}
                />
              </svg>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-burnt">{token.label}</div>
                <div className="text-xs text-burnt/85">
                  {token.visibilityRange} · {token.patternLabel}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
