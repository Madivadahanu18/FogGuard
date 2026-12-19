import { memo, useCallback, useEffect, useMemo, useState } from 'react';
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

const MARKER_STYLES = {
  accident: { color: '#F3F6EF', weight: 2, fillColor: '#DC2626', fillOpacity: 0.9 },
  confirmed: { color: '#F3F6EF', weight: 2, fillColor: '#F97316', fillOpacity: 0.9 },
  unconfirmed: { color: '#F3F6EF', weight: 2, fillColor: '#EAB308', fillOpacity: 0.9 },
} as const;

const TOOLTIP_OFFSET: [number, number] = [0, -10];

interface HazardMarkerProps {
  report: Report;
  currentDeviceId: string;
  userPosition: LatLon | null;
  confirmedByMe: boolean;
  nowMs: number;
  isConfirming: boolean;
  onConfirmClick: (reportId: string) => void;
}

const HazardMarker = memo(function HazardMarker({
  report,
  currentDeviceId,
  userPosition,
  confirmedByMe,
  nowMs,
  isConfirming,
  onConfirmClick,
}: HazardMarkerProps) {
  const confirmed = isReportConfirmed(report);
  const confirmedSet = useMemo(
    () => (confirmedByMe ? new Set([report.id]) : new Set<string>()),
    [confirmedByMe, report.id],
  );
  const confirmCheck = canConfirmReport(report, currentDeviceId, userPosition, confirmedSet);
  const typeLabel = TYPE_LABELS[report.type] ?? report.type;
  const pathOptions =
    report.type === 'accident'
      ? MARKER_STYLES.accident
      : confirmed
        ? MARKER_STYLES.confirmed
        : MARKER_STYLES.unconfirmed;

  return (
    <CircleMarker
      center={[report.lat, report.lon]}
      radius={10}
      pathOptions={pathOptions}
    >
      <Tooltip
        key={confirmed ? 'confirmed-tip' : 'unconfirmed-tip'}
        permanent={!confirmed}
        direction="top"
        offset={TOOLTIP_OFFSET}
      >
        <span className="text-xs font-bold text-ink">
          {confirmed
            ? `${typeLabel} · Confirmed (${report.confirmations})`
            : `${typeLabel} · Unconfirmed`}
        </span>
      </Tooltip>

      <Popup>
        <div className="min-w-[200px] space-y-2 text-ink">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-sm font-extrabold text-pine">{typeLabel}</strong>
            <span
              className={
                confirmed
                  ? 'rounded-full bg-moss px-2 py-0.5 text-[11px] font-bold text-ink'
                  : 'rounded-full bg-leaf/70 px-2 py-0.5 text-[11px] font-bold text-pine'
              }
            >
              {confirmed ? 'Confirmed' : 'Unconfirmed'}
            </span>
          </div>

          {report.visibility_class ? (
            <div className="text-xs font-medium text-muted">
              Visibility: {report.visibility_class.replace('_', ' ')}
            </div>
          ) : null}

          {report.note ? <p className="text-xs text-ink">{report.note}</p> : null}

          <div className="flex items-center justify-between text-xs text-muted">
            <span>
              {report.confirmations}{' '}
              {report.confirmations === 1 ? 'confirmation' : 'confirmations'}
            </span>
            <span>{formatExpiryCountdown(report.created_at, undefined, nowMs)}</span>
          </div>

          {confirmCheck.allowed ? (
            <button
              type="button"
              disabled={isConfirming}
              onClick={() => onConfirmClick(report.id)}
              className="w-full rounded-lg bg-moss px-3 py-2 text-xs font-extrabold text-ink transition-colors hover:bg-pine hover:text-canvas disabled:bg-linen disabled:text-muted/60"
            >
              {isConfirming ? 'Confirming…' : 'Confirm — I see it too'}
            </button>
          ) : report.device_id !== currentDeviceId && confirmCheck.reason ? (
            <p className="text-[11px] text-muted">{confirmCheck.reason}</p>
          ) : null}
        </div>
      </Popup>
    </CircleMarker>
  );
});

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

  const uniqueActiveReports = useMemo(() => {
    const seen = new Set<string>();
    const result: Report[] = [];
    for (const report of reports) {
      if (report.dismissed || seen.has(report.id)) continue;
      seen.add(report.id);
      result.push(report);
    }
    return result;
  }, [reports]);

  const handleConfirmClick = useCallback(
    (reportId: string) => {
      setConfirmingId(reportId);
      void onConfirmReport(reportId).finally(() => setConfirmingId(null));
    },
    [onConfirmReport],
  );

  return (
    <>
      {uniqueActiveReports.map((report) => (
        <HazardMarker
          key={report.id}
          report={report}
          currentDeviceId={currentDeviceId}
          userPosition={userPosition}
          confirmedByMe={confirmedByMeIds.has(report.id)}
          nowMs={nowMs}
          isConfirming={confirmingId === report.id}
          onConfirmClick={handleConfirmClick}
        />
      ))}
    </>
  );
}
