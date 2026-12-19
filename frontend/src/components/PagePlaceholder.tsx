import type { ReactNode } from 'react';
import { useAppStore } from '@/store';

interface PagePlaceholderProps {
  title: string;
  subtitle: string;
  routeTag: string;
  children?: ReactNode;
}

export function PagePlaceholder({ title, subtitle, routeTag, children }: PagePlaceholderProps) {
  const mode = useAppStore((state) => state.mode);
  const deviceId = useAppStore((state) => state.deviceId);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <section className="rounded-xl border border-leaf/70 bg-card p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-md border border-pine/30 bg-leaf/60 px-2.5 py-1 font-mono text-xs text-pine">
            {routeTag}
          </span>
          <span className="text-xs text-muted">
            Mode: <strong className="text-ink">{mode.toUpperCase()}</strong> · Device:{' '}
            <code className="text-ink">{deviceId.slice(0, 8)}…</code>
          </span>
        </div>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-pine sm:text-3xl">
          {title}
        </h1>
        <p className="mt-1.5 text-sm text-ink sm:text-base">{subtitle}</p>
      </section>

      {children}
    </div>
  );
}
