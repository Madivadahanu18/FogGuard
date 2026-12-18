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
      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-xs text-amber-300">
            {routeTag}
          </span>
          <span className="text-xs text-slate-400">
            Mode: <strong className="text-slate-200">{mode.toUpperCase()}</strong> · Device:{' '}
            <code className="text-slate-300">{deviceId.slice(0, 8)}…</code>
          </span>
        </div>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          {title}
        </h1>
        <p className="mt-1.5 text-sm text-slate-300 sm:text-base">{subtitle}</p>
      </section>

      {children}
    </div>
  );
}
