import { Activity, CheckCircle2, CloudFog, FileWarning, XCircle } from 'lucide-react';
import type { AdminStats } from '@/types/domain';

interface AdminKpiCardsProps {
  stats: AdminStats | null;
}

export function AdminKpiCards({ stats }: AdminKpiCardsProps) {
  const cards = [
    {
      label: 'Reports (24h)',
      value: stats?.reports_24h ?? 0,
      icon: FileWarning,
      accent: 'border-slate-700 text-amber-300',
    },
    {
      label: 'Confirmed',
      value: stats?.confirmed ?? 0,
      icon: CheckCircle2,
      accent: 'border-emerald-600/60 text-emerald-300',
    },
    {
      label: 'Dismissed',
      value: stats?.dismissed ?? 0,
      icon: XCircle,
      accent: 'border-slate-700 text-slate-300',
    },
    {
      label: 'Active fog segments',
      value: stats?.active_fog_segments ?? 0,
      icon: CloudFog,
      accent: 'border-orange-500/60 text-orange-300',
    },
  ];

  const byTypeEntries = Object.entries(stats?.reports_by_type ?? {});

  return (
    <section aria-label="Key corridor metrics" className="space-y-3" data-testid="admin-kpi-cards">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className={`rounded-2xl border bg-slate-900 p-4 ${card.accent}`}>
              <div className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                <span>{card.label}</span>
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              </div>
              <div className="mt-2 text-3xl font-black tabular-nums text-white">{card.value}</div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900 px-4 py-3">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
          <Activity className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
          Reports by type:
        </span>
        {byTypeEntries.length === 0 ? (
          <span className="text-xs text-slate-400">No reports recorded</span>
        ) : (
          byTypeEntries.map(([type, count]) => (
            <span
              key={type}
              className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-xs font-bold text-slate-200"
            >
              {type.replace('_', ' ')}: <strong className="text-amber-300">{count}</strong>
            </span>
          ))
        )}
      </div>
    </section>
  );
}
