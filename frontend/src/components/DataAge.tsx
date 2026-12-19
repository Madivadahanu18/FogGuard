import clsx from 'clsx';
import { Clock, WifiOff } from 'lucide-react';
import { formatRelativeAge } from '@/lib/cache/formatAge';
import type { ConfidenceLevel } from '@/types/domain';

interface DataAgeProps {
  fetchedAt?: string | null;
  confidence?: ConfidenceLevel;
  stale?: boolean;
  nowMs?: number;
  className?: string;
}

const CONFIDENCE_LABELS: Record<ConfidenceLevel, string> = {
  high: 'High confidence',
  medium: 'Medium confidence',
  low: 'Low confidence',
};

export function DataAge({ fetchedAt, confidence, stale = false, nowMs, className }: DataAgeProps) {
  const ageText = formatRelativeAge(fetchedAt, nowMs);
  const confidenceText = confidence ? CONFIDENCE_LABELS[confidence] : null;

  return (
    <div className={clsx('inline-flex flex-wrap items-center gap-2 text-xs', className)}>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-leaf/60 bg-linen px-2.5 py-0.5 font-medium text-ink">
        <Clock className="h-3.5 w-3.5 shrink-0 text-pine" aria-hidden="true" />
        <span>
          {ageText}
          {confidenceText ? ` · ${confidenceText}` : ''}
        </span>
      </span>

      {stale ? (
        <span className="inline-flex items-center gap-1 rounded-full border border-pine/30 bg-leaf/70 px-2 py-0.5 font-semibold text-ink">
          <WifiOff className="h-3 w-3 shrink-0 text-pine" aria-hidden="true" />
          <span>Cached — offline</span>
        </span>
      ) : null}
    </div>
  );
}
