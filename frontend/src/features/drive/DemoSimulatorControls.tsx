import clsx from 'clsx';
import { FastForward, Pause, Play, RotateCcw } from 'lucide-react';

export type SimMultiplier = 1 | 5 | 20;

interface DemoSimulatorControlsProps {
  isPlaying: boolean;
  multiplier: SimMultiplier;
  simKm: number;
  totalKm: number;
  onTogglePlay: () => void;
  onSelectMultiplier: (multiplier: SimMultiplier) => void;
  onJumpKm: (km: number) => void;
  onReset: () => void;
}

const MULTIPLIERS: SimMultiplier[] = [1, 5, 20];

export function DemoSimulatorControls({
  isPlaying,
  multiplier,
  simKm,
  totalKm,
  onTogglePlay,
  onSelectMultiplier,
  onJumpKm,
  onReset,
}: DemoSimulatorControlsProps) {
  return (
    <section
      aria-label="Demo route simulator"
      data-testid="demo-simulator-controls"
      className="rounded-xl border border-yellow-500/60 bg-card p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-pine">
            NH65 Demo Simulator (Vijayawada → Hyderabad)
          </h2>
          <p className="text-xs text-muted">
            Position: <strong className="text-ink">{simKm.toFixed(1)} km</strong> /{' '}
            {totalKm.toFixed(0)} km · Speed multiplier:{' '}
            <strong className="text-ink">{multiplier}x</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            data-testid="demo-play-btn"
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-yellow-400 px-4 py-2 text-sm font-extrabold text-black hover:bg-yellow-300"
          >
            {isPlaying ? (
              <>
                <Pause className="h-4 w-4" aria-hidden="true" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>Play</span>
              </>
            )}
          </button>

          {MULTIPLIERS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onSelectMultiplier(m)}
              data-testid={`demo-speed-${m}x`}
              className={clsx(
                'min-h-[48px] rounded-xl border px-3.5 py-2 text-sm font-bold',
                multiplier === m
                  ? 'border-yellow-500 bg-yellow-400 text-black'
                  : 'border-pine/40 bg-canvas text-pine hover:bg-leaf/50',
              )}
            >
              {m}x
            </button>
          ))}

          <button
            type="button"
            onClick={() => onJumpKm(30)}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-pine/40 bg-canvas px-3 py-2 text-xs font-semibold text-pine transition-colors hover:bg-leaf/50"
          >
            <FastForward className="h-4 w-4" aria-hidden="true" />
            <span>km 30</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            aria-label="Reset demo simulation"
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-pine/40 bg-canvas px-3 py-2 text-xs font-semibold text-pine transition-colors hover:bg-leaf/50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      <div className="mt-3">
        <label htmlFor="demo-km-slider" className="sr-only">
          Route distance in kilometres
        </label>
        <input
          id="demo-km-slider"
          type="range"
          min={0}
          max={totalKm}
          step={0.5}
          value={simKm}
          onChange={(e) => onJumpKm(Number(e.target.value))}
          className="h-2 w-full cursor-pointer accent-yellow-400"
        />
      </div>
    </section>
  );
}
