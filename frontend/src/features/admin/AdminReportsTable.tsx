import { useState } from 'react';
import clsx from 'clsx';
import { Check, X } from 'lucide-react';
import {
  filterAndSortReports,
  getReportStatus,
  type ReportStatus,
  type SortDirection,
} from '@/features/admin/adminUtils';
import { formatExpiryCountdown } from '@/features/reports/reportUtils';
import type { Report } from '@/types/domain';

interface AdminReportsTableProps {
  reports: Report[];
  busyId: string | null;
  onVerify: (reportId: string) => Promise<void>;
  onDismiss: (reportId: string) => Promise<void>;
}

const STATUS_BADGE: Record<ReportStatus, string> = {
  confirmed: 'border-pine/30 bg-moss text-ink',
  unconfirmed: 'border-leaf bg-leaf/60 text-pine',
  dismissed: 'border-linen bg-linen text-muted',
};

const REPORT_TYPES = ['all', 'fog', 'accident', 'stopped_vehicle', 'obstacle', 'animal'];

export function AdminReportsTable({
  reports,
  busyId,
  onVerify,
  onDismiss,
}: AdminReportsTableProps) {
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ReportStatus>('all');
  const [sortOrder, setSortOrder] = useState<SortDirection>('newest');

  const rows = filterAndSortReports(reports, { typeFilter, statusFilter, sortOrder });

  return (
    <section
      aria-label="Reports moderation table"
      className="rounded-xl border border-leaf/70 bg-card p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-extrabold text-pine">Reports Queue ({rows.length})</h2>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted">
            <span>Type</span>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              data-testid="admin-filter-type"
              className="min-h-[38px] rounded-xl border border-moss/60 bg-canvas px-2.5 py-1 text-xs font-semibold text-ink"
            >
              {REPORT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t === 'all' ? 'All types' : t.replace('_', ' ')}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-xs text-muted">
            <span>Status</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | ReportStatus)}
              data-testid="admin-filter-status"
              className="min-h-[38px] rounded-xl border border-moss/60 bg-canvas px-2.5 py-1 text-xs font-semibold text-ink"
            >
              <option value="all">All statuses</option>
              <option value="unconfirmed">Unconfirmed</option>
              <option value="confirmed">Confirmed</option>
              <option value="dismissed">Dismissed</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-xs text-muted">
            <span>Sort</span>
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as SortDirection)}
              data-testid="admin-sort-order"
              className="min-h-[38px] rounded-xl border border-moss/60 bg-canvas px-2.5 py-1 text-xs font-semibold text-ink"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </label>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto rounded-lg border border-linen">
        <table className="w-full min-w-[760px] border-collapse text-left text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-pine bg-pine text-xs uppercase tracking-wider text-canvas">
              <th className="px-3 py-2.5">Type</th>
              <th className="px-3 py-2.5">Location</th>
              <th className="px-3 py-2.5">Created</th>
              <th className="px-3 py-2.5">Expires</th>
              <th className="px-3 py-2.5">Confirmations</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-linen">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="bg-canvas px-3 py-6 text-center text-muted">
                  No reports match the selected filters.
                </td>
              </tr>
            ) : (
              rows.map((report) => {
                const status = getReportStatus(report);
                const isBusy = busyId === report.id;
                return (
                  <tr
                    key={report.id}
                    data-testid={`admin-row-${report.id}`}
                    className="odd:bg-canvas even:bg-card/60"
                  >
                    <td className="px-3 py-3 font-bold capitalize text-ink">
                      <div>{report.type.replace('_', ' ')}</div>
                      {report.note ? (
                        <div className="max-w-xs truncate text-xs font-normal text-muted">
                          {report.note}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-ink">
                      {report.lat.toFixed(4)}, {report.lon.toFixed(4)}
                      {typeof report.km_marker === 'number' ? ` (km ${report.km_marker})` : ''}
                    </td>
                    <td className="px-3 py-3 text-xs text-muted">
                      {new Date(report.created_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-3 py-3 text-xs text-muted">
                      {formatExpiryCountdown(report.created_at)}
                    </td>
                    <td className="px-3 py-3 font-bold text-pine">{report.confirmations}</td>
                    <td className="px-3 py-3">
                      <span
                        className={clsx(
                          'inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold capitalize',
                          STATUS_BADGE[status],
                        )}
                      >
                        {status}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          disabled={isBusy || status === 'confirmed'}
                          onClick={() => void onVerify(report.id)}
                          data-testid={`verify-btn-${report.id}`}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-moss px-2.5 py-1 text-xs font-bold text-ink transition-colors hover:bg-pine hover:text-canvas disabled:bg-linen disabled:text-muted/60"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Verify</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || status === 'dismissed'}
                          onClick={() => void onDismiss(report.id)}
                          data-testid={`dismiss-btn-${report.id}`}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-pine/40 bg-canvas px-2.5 py-1 text-xs font-bold text-pine transition-colors hover:bg-leaf/50 disabled:border-linen disabled:bg-linen disabled:text-muted/60"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Dismiss</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
