import { PagePlaceholder } from '@/components/PagePlaceholder';

export function SosPage() {
  return (
    <PagePlaceholder
      title="Emergency SOS"
      subtitle="Country-specific emergency helpline dials, live location sharing link, and nearest hospitals."
      routeTag="ROUTE /sos"
    >
      <div className="rounded-2xl border border-dashed border-red-800/70 bg-red-950/20 p-6 text-sm text-slate-200">
        One-tap emergency numbers and live location share controls will render here.
      </div>
    </PagePlaceholder>
  );
}
