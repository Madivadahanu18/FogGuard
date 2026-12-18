import { RefreshCw, WifiOff } from 'lucide-react';
import { useAppStore } from '@/store';

interface ApiErrorBannerProps {
  message: string;
  onRetry?: () => void;
  showDemoHint?: boolean;
}

export function ApiErrorBanner({ message, onRetry, showDemoHint = true }: ApiErrorBannerProps) {
  const mode = useAppStore((s) => s.mode);
  const setMode = useAppStore((s) => s.setMode);

  return (
    <div
      role="alert"
      data-testid="api-error-banner"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-red-700 bg-concrete px-4 py-3 text-sm text-burnt"
    >
      <div className="flex items-start gap-2.5">
        <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
        <div>
          <p className="font-bold text-burnt">{message}</p>
          <p className="mt-0.5 text-xs text-burnt/85">
            Backend API unreachable and no cached response is available for this request.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-burnt bg-sage px-3 py-1.5 text-xs font-bold text-burnt hover:bg-sage/80"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        ) : null}

        {showDemoHint && mode === 'live' ? (
          <button
            type="button"
            onClick={() => setMode('demo')}
            className="min-h-[38px] rounded-xl bg-burnt px-3 py-1.5 text-xs font-extrabold text-sage hover:bg-burnt/85"
          >
            Try Demo mode
          </button>
        ) : null}
      </div>
    </div>
  );
}
