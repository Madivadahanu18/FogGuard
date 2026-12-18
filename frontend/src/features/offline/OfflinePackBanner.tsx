import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { formatSavedTime, loadRoutePack, type RoutePack } from '@/features/offline/routePack';
import { useAppStore } from '@/store';

export function OfflinePackBanner() {
  const isOnline = useAppStore((s) => s.isOnline);
  const [pack, setPack] = useState<RoutePack | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadRoutePack().then((loaded) => {
      if (!cancelled) {
        setPack(loaded ?? null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOnline]);

  if (isOnline || !pack) {
    return null;
  }

  return (
    <div
      role="status"
      data-testid="offline-pack-banner"
      className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400 bg-amber-950/80 px-4 py-2.5 text-sm font-bold text-amber-100"
    >
      <span className="inline-flex items-center gap-2">
        <WifiOff className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
        <span>Offline — data from {formatSavedTime(pack.saved_at)}</span>
      </span>
      <span className="text-xs font-medium text-amber-200">
        Using saved Route Pack ({pack.segments.length} segments · {pack.pois.length} POIs)
      </span>
    </div>
  );
}
