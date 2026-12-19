import clsx from 'clsx';
import { Gauge } from 'lucide-react';

interface SpeedPanelProps {
  speedKmh: number;
  advisorySpeedKmh: number | null;
}

export function SpeedPanel({ speedKmh, advisorySpeedKmh }: SpeedPanelProps) {
  const roundedSpeed = Math.max(0, Math.round(speedKmh));
  const isOverAdvisory = advisorySpeedKmh !== null && roundedSpeed > advisorySpeedKmh;

  return (
    <section
      data-testid="speed-panel"
      aria-label="Current speed and advisory speed"
      className={clsx(
        'grid grid-cols-2 gap-3 rounded-2xl border-2 p-4 transition-colors sm:p-5',
        isOverAdvisory
          ? 'border-red-300 bg-red-900/95 text-white'
          : 'border-leaf/70 bg-card text-ink shadow-sm',
      )}
    >
      <div className="flex flex-col justify-between">
        <span
          className={clsx(
            'inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider',
            isOverAdvisory ? 'text-red-100' : 'text-muted',
          )}
        >
          <Gauge className="h-4 w-4" aria-hidden="true" />
          Current speed
        </span>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span className="text-4xl font-black tabular-nums sm:text-5xl">{roundedSpeed}</span>
          <span
            className={clsx(
              'text-sm font-semibold',
              isOverAdvisory ? 'text-red-100' : 'text-muted',
            )}
          >
            km/h
          </span>
        </div>
        {isOverAdvisory ? (
          <span className="mt-1 text-xs font-extrabold uppercase tracking-wide text-red-200">
            Above advisory — slow down
          </span>
        ) : null}
      </div>

      <div className={clsx('flex flex-col justify-between border-l pl-4', isOverAdvisory ? 'border-red-200/30' : 'border-leaf')}>
        <span
          className={clsx(
            'text-xs font-bold uppercase tracking-wider',
            isOverAdvisory ? 'text-red-100' : 'text-muted',
          )}
        >
          Advisory
        </span>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span
            className={clsx(
              'text-4xl font-black tabular-nums sm:text-5xl',
              isOverAdvisory ? 'text-white' : 'text-pine',
            )}
          >
            {advisorySpeedKmh !== null ? advisorySpeedKmh : '—'}
          </span>
          <span
            className={clsx(
              'text-sm font-semibold',
              isOverAdvisory ? 'text-red-100' : 'text-muted',
            )}
          >
            {advisorySpeedKmh !== null ? 'km/h' : 'Posted limit'}
          </span>
        </div>
        <span className={clsx('mt-1 text-xs', isOverAdvisory ? 'text-red-100' : 'text-muted')}>
          {advisorySpeedKmh !== null ? 'IMD visibility stopping guide' : 'Use posted road limit'}
        </span>
      </div>
    </section>
  );
}
