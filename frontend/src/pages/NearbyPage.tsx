import { PagePlaceholder } from '@/components/PagePlaceholder';

export function NearbyPage() {
  return (
    <PagePlaceholder
      title="Nearby Off-Road Stops & Services"
      subtitle="Off-road fuel stations, rest areas, services, toll plazas, hospitals, clinics, and police stations."
      routeTag="ROUTE /nearby"
    >
      <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 p-6 text-sm text-slate-300">
        Off-road stopping locations (never road shoulders) and emergency medical facilities will
        render here.
      </div>
    </PagePlaceholder>
  );
}
