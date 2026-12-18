import { PagePlaceholder } from '@/components/PagePlaceholder';

export function ReportPage() {
  return (
    <PagePlaceholder
      title="Report Visibility or Hazard"
      subtitle="Submit anonymous crowd-sourced fog density or stopped-traffic observations for fellow drivers."
      routeTag="ROUTE /report"
    >
      <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 p-6 text-sm text-slate-300">
        Quick-tap and voice-assisted visibility reporting form will render here.
      </div>
    </PagePlaceholder>
  );
}
