import { FogLegend } from '@/components/FogLegend';
import { PagePlaceholder } from '@/components/PagePlaceholder';

export function DrivePage() {
  return (
    <PagePlaceholder
      title="Drive Mode"
      subtitle="High-contrast cockpit alerts, advisory speed guidance, and hands-free voice reporting while moving."
      routeTag="ROUTE /drive"
    >
      <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 p-6 text-sm text-slate-300">
        Active driving HUD (≥ 56 px touch targets when speed &gt; 10 km/h) will render here.
      </div>
      <FogLegend compact />
    </PagePlaceholder>
  );
}
