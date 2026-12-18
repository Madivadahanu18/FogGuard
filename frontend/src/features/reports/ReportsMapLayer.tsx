import { useEffect, useState } from 'react';
import { CircleMarker, Popup, Tooltip } from 'react-leaflet';
import {
  canConfirmReport,
  formatExpiryCountdown,
  isReportConfirmed,
} from '@/features/reports/reportUtils';
import type { LatLon, Report } from '@/types/domain';

interface ReportsMapLayerProps {
  reports: Report[];
  currentDeviceId: string;
  userPosition: LatLon | null;
  confirmedByMeIds: ReadonlySet<string>;
  onConfirmReport: (reportId: string) => Promise<void>;
}

const TYPE_LABELS: Record<string, string> = {
  fog: 'Fog',
  accident: 'Accident',
  stopped_vehicle: 'Stopped vehicle',
  obstacle: 'Obstacle',
  animal: 'Animal',
};

export function ReportsMapLayer({
  reports,
  currentDeviceId,
  userPosition,
  confirmedByMeIds,
  onConfirmReport,
}: ReportsMapLayerProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <>
      {reports
        .filter((r) => !r.dismissed)
        .map((report) => {
          const confirmed = isReportConfirmed(report);
          const confirmCheck = canConfirmReport(
            report,
            currentDeviceId,
            userPosition,
            confirmedByMeIds,
          );
          const typeLabel = TYPE_LABELS[report.type] ?? report.type;
          const color = report.type === 'accident' ? '#DC2626' : confirmed ? '#F97316' : '#EAB308';

          return (
            <CircleMarker
              key={report.id}
              center={[report.lat, report.lon]}
              radius={10}
              pathOptions={{
                color: '#FFFFFF',
                weight: 2,
                fillColor: color,
                fillOpacity: 0.9,
              }}
            >
              {!confirmed ? (
                <Tooltip permanent direction="top" offset={[0, -10]}>
                  <span className="text-xs font-bold text-slate-950">
                    {typeLabel} · Unconfirmed
                  </span>
                </Tooltip>
              ) : (
                <Tooltip direction="top" offset={[0, -10]}>
                  <span className="text-xs font-bold text-slate-950">
                    {typeLabel} · Confirmed ({report.confirmations})
                  </span>
                </Tooltip>
              )}

              <Popup>
                <div className="min-w-[200px] space-y-2 text-slate-900">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-sm font-extrabold">{typeLabel}</strong>
                    <span
                      className={
                        confirmed
                          ? 'rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900'
                          : 'rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900'
                      }
                    >
                      {confirmed ? 'Confirmed' : 'Unconfirmed'}
                    </span>
                  </div>

                  {report.visibility_class ? (
                    <div className="text-xs font-medium text-slate-700">
                      Visibility: {report.visibility_class.replace('_', ' ')}
                    </div>
                  ) : null}

                  {report.note ? <p className="text-xs text-slate-700">{report.note}</p> : null}

                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>
                      {report.confirmations}{' '}
                      {report.confirmations === 1 ? 'confirmation' : 'confirmations'}
                    </span>
                    <span>{formatExpiryCountdown(report.created_at, undefined, nowMs)}</span>
                  </div>

                  {confirmCheck.allowed ? (
                    <button
                      type="button"
                      disabled={confirmingId === report.id}
                      onClick={() => {
                        setConfirmingId(report.id);
                        void onConfirmReport(report.id).finally(() => setConfirmingId(null));
                      }}
                      className="w-full rounded-lg bg-amber-500 px-3 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
                    >
                      {confirmingId === report.id ? 'Confirming…' : 'Confirm — I see it too'}
                    </button>
                  ) : report.device_id !== currentDeviceId && confirmCheck.reason ? (
                    <p className="text-[11px] text-slate-500">{confirmCheck.reason}</p>
                  ) : null}
                </div>
              </Popup>
            </CircleMarker>
          );
        })}
    </>
  );
}
