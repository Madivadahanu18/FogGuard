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
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500 bg-red-950/75 px-4 py-3 text-sm text-red-100"
    >
      <div className="flex items-start gap-2.5">
        <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-red-300" aria-hidden="true" />
        <div>
          <p className="font-bold">{message}</p>
          <p className="mt-0.5 text-xs text-red-200">
            Backend API unreachable and no cached response is available for this request.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-300/60 bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        ) : null}

        {showDemoHint && mode === 'live' ? (
          <button
            type="button"
            onClick={() => setMode('demo')}
            className="min-h-[38px] rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
          >
            Try Demo mode
          </button>
        ) : null}
      </div>
    </div>
  );
}
