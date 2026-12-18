import { FogLegend } from '@/components/FogLegend';
import { PagePlaceholder } from '@/components/PagePlaceholder';

export function PlanTripPage() {
  return (
    <PagePlaceholder
      title="Plan Trip"
      subtitle="Check 2 km highway visibility segments, advisory speeds, and verified off-road stops before driving."
      routeTag="ROUTE /"
    >
      <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 p-6 text-sm text-slate-300">
        Route planner map, origin/destination geocoding, and segment visibility timeline will render
        here.
      </div>
      <FogLegend />
    </PagePlaceholder>
  );
}
