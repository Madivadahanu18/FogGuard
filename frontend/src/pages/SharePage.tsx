import { useParams } from 'react-router-dom';
import { PagePlaceholder } from '@/components/PagePlaceholder';

export function SharePage() {
  const { id } = useParams<{ id: string }>();

  return (
    <PagePlaceholder
      title="Live Location Share"
      subtitle="Public read-only view of shared driver coordinates and latest update timestamp."
      routeTag={`ROUTE /share/${id ?? ''}`}
    >
      <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 p-6 text-sm text-slate-300">
        Live coordinates map for share session <code className="text-amber-300">{id}</code> will
        render here.
      </div>
    </PagePlaceholder>
  );
}
