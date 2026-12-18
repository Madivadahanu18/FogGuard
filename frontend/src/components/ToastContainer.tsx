import { useEffect } from 'react';
import clsx from 'clsx';
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { useToastStore, type ToastItem, type ToastVariant } from '@/store';

const VARIANT_STYLES: Record<
  ToastVariant,
  { container: string; icon: typeof Info; iconClass: string }
> = {
  info: {
    container: 'border-sky-500 bg-slate-900 text-slate-50',
    icon: Info,
    iconClass: 'text-sky-400',
  },
  success: {
    container: 'border-emerald-500 bg-slate-900 text-slate-50',
    icon: CheckCircle2,
    iconClass: 'text-emerald-400',
  },
  warning: {
    container: 'border-amber-400 bg-slate-900 text-slate-50',
    icon: TriangleAlert,
    iconClass: 'text-amber-300',
  },
  error: {
    container: 'border-red-500 bg-slate-900 text-slate-50',
    icon: AlertCircle,
    iconClass: 'text-red-400',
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
        'pointer-events-auto flex w-full items-start gap-3 rounded-xl border-l-4 px-4 py-3 shadow-xl ring-1 ring-slate-700',
        style.container,
      )}
    >
      <Icon className={clsx('mt-0.5 h-5 w-5 shrink-0', style.iconClass)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-white">{toast.title}</p>
        {toast.description ? (
          <p className="mt-0.5 text-xs text-slate-300">{toast.description}</p>
        ) : null}
        {toast.action ? (
          <button
            type="button"
            onClick={() => {
              toast.action?.onClick();
              dismissToast(toast.id);
            }}
            className="mt-2 inline-flex min-h-[32px] items-center rounded-lg bg-amber-400 px-3 py-1 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
          >
            {toast.action.label}
          </button>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => dismissToast(toast.id)}
        aria-label="Dismiss notification"
        className="rounded-md p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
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
