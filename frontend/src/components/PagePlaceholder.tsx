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
      <section className="rounded-2xl border border-burnt/60 bg-concrete p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-md border border-burnt/60 bg-sage px-2.5 py-1 font-mono text-xs text-burnt">
            {routeTag}
          </span>
          <span className="text-xs text-burnt/85">
            Mode: <strong className="text-burnt">{mode.toUpperCase()}</strong> · Device:{' '}
            <code className="text-burnt">{deviceId.slice(0, 8)}…</code>
          </span>
        </div>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-burnt sm:text-3xl">
          {title}
        </h1>
        <p className="mt-1.5 text-sm text-burnt sm:text-base">{subtitle}</p>
      </section>

      {children}
    </div>
  );
}
