import { PagePlaceholder } from '@/components/PagePlaceholder';

export function AdminPage() {
  return (
    <PagePlaceholder
      title="Admin Verification & Overview"
      subtitle="Verify or dismiss crowd reports and inspect 24-hour corridor activity."
      routeTag="ROUTE /admin"
    >
      <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 p-6 text-sm text-slate-300">
        Admin verification queue and metrics dashboard will render here.
      </div>
    </PagePlaceholder>
  );
}
