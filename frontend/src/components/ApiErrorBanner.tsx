import { RefreshCw, WifiOff } from 'lucide-react';
import { useAppStore } from '@/store';

interface ApiErrorBannerProps {
  message: string;
  detail?: string;
  onRetry?: () => void;
  showDemoHint?: boolean;
}

export function ApiErrorBanner({
  message,
  detail,
  onRetry,
  showDemoHint = true,
}: ApiErrorBannerProps) {
  const mode = useAppStore((s) => s.mode);
  const setMode = useAppStore((s) => s.setMode);

  return (
    <div
      role="alert"
      data-testid="api-error-banner"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-red-700 bg-card px-4 py-3 text-sm text-ink shadow-sm"
    >
      <div className="flex items-start gap-2.5">
        <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
        <div>
          <p className="font-bold text-ink">{message}</p>
          <p className="mt-0.5 text-xs text-muted">
            {detail ??
              'Backend API unreachable and no cached response is available for this request.'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-pine/40 bg-canvas px-3 py-1.5 text-xs font-bold text-pine transition-colors hover:bg-leaf/50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        ) : null}

        {showDemoHint && mode === 'live' ? (
          <button
            type="button"
            onClick={() => setMode('demo')}
            data-testid="try-demo-mode-btn"
            className="min-h-[38px] rounded-xl bg-moss px-3 py-1.5 text-xs font-extrabold text-ink transition-colors hover:bg-pine hover:text-canvas"
          >
            Try Demo mode
          </button>
        ) : null}
      </div>
    </div>
  );
}
