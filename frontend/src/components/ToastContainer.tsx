import { useEffect } from 'react';
import clsx from 'clsx';
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { useToastStore, type ToastItem, type ToastVariant } from '@/store';

const VARIANT_STYLES: Record<
  ToastVariant,
  {
    container: string;
    icon: typeof Info;
    iconClass: string;
    titleClass: string;
    descClass: string;
    closeClass: string;
  }
> = {
  info: {
    container: 'border-pine/30 border-l-moss bg-canvas text-ink ring-1 ring-leaf/60',
    icon: Info,
    iconClass: 'text-pine',
    titleClass: 'text-ink',
    descClass: 'text-muted',
    closeClass: 'text-pine hover:bg-leaf/50',
  },
  success: {
    container: 'border-pine/30 border-l-moss bg-canvas text-ink ring-1 ring-leaf/60',
    icon: CheckCircle2,
    iconClass: 'text-pine',
    titleClass: 'text-ink',
    descClass: 'text-muted',
    closeClass: 'text-pine hover:bg-leaf/50',
  },
  warning: {
    container: 'border-amber-500 border-l-amber-500 bg-canvas text-ink ring-1 ring-amber-400/50',
    icon: TriangleAlert,
    iconClass: 'text-amber-700',
    titleClass: 'text-ink',
    descClass: 'text-muted',
    closeClass: 'text-pine hover:bg-leaf/50',
  },
  error: {
    container: 'border-red-300 bg-red-700 text-white ring-1 ring-red-400',
    icon: AlertCircle,
    iconClass: 'text-white',
    titleClass: 'text-white',
    descClass: 'text-red-100',
    closeClass: 'text-red-100 hover:bg-red-800 hover:text-white',
  },
};

function ToastCard({ toast }: { toast: ToastItem }) {
  const dismissToast = useToastStore((state) => state.dismissToast);
  const style = VARIANT_STYLES[toast.variant];
  const Icon = style.icon;

  useEffect(() => {
    if (toast.durationMs <= 0) {
      return;
    }
    const timer = window.setTimeout(() => {
      dismissToast(toast.id);
    }, toast.durationMs);
    return () => window.clearTimeout(timer);
  }, [dismissToast, toast.durationMs, toast.id]);

  return (
    <div
      role="status"
      className={clsx(
        'pointer-events-auto flex w-full items-start gap-3 rounded-xl border-l-4 px-4 py-3 shadow-xl',
        style.container,
      )}
    >
      <Icon className={clsx('mt-0.5 h-5 w-5 shrink-0', style.iconClass)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className={clsx('text-sm font-semibold', style.titleClass)}>{toast.title}</p>
        {toast.description ? (
          <p className={clsx('mt-0.5 text-xs', style.descClass)}>{toast.description}</p>
        ) : null}
        {toast.action ? (
          <button
            type="button"
            onClick={() => {
              toast.action?.onClick();
              dismissToast(toast.id);
            }}
            className="mt-2 inline-flex min-h-[32px] items-center rounded-lg bg-moss px-3 py-1 text-xs font-extrabold text-ink transition-colors hover:bg-pine hover:text-canvas"
          >
            {toast.action.label}
          </button>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => dismissToast(toast.id)}
        aria-label="Dismiss notification"
        className={clsx('rounded-md p-1', style.closeClass)}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastContainer() {
  const toasts = useToastStore((state) => state.toasts);

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed right-4 top-20 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
    >
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
