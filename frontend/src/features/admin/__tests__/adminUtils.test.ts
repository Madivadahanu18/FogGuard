import assert from 'node:assert/strict';
import test from 'node:test';
import {
  filterAndSortReports,
  formatLastSuccess,
  getReportStatus,
} from '@/features/admin/adminUtils';
import { DemoProvider } from '@/lib/api/DemoProvider';
import type { Report } from '@/types/domain';

test('getReportStatus and filterAndSortReports handle type, status, and chronological sorting', () => {
  const reports: Report[] = [
    {
      id: '1',
      device_id: 'd1',
      type: 'fog',
      lat: 16.5,
      lon: 80.5,
      confirmations: 1,
      confirmed: false,
      created_at: '2026-12-18T08:00:00.000Z',
    },
    {
      id: '2',
      device_id: 'd2',
      type: 'accident',
      lat: 16.6,
      lon: 80.4,
      confirmations: 3,
      confirmed: true,
      created_at: '2026-12-18T09:00:00.000Z',
    },
    {
      id: '3',
      device_id: 'd3',
      type: 'fog',
      lat: 16.7,
      lon: 80.3,
      confirmations: 1,
      dismissed: true,
      created_at: '2026-12-18T10:00:00.000Z',
    },
  ];

  assert.equal(getReportStatus(reports[0]), 'unconfirmed');
  assert.equal(getReportStatus(reports[1]), 'confirmed');
  assert.equal(getReportStatus(reports[2]), 'dismissed');

  const fogNewest = filterAndSortReports(reports, {
    typeFilter: 'fog',
    statusFilter: 'all',
    sortOrder: 'newest',
  });
  assert.deepEqual(
    fogNewest.map((r) => r.id),
    ['3', '1'],
  );

  const confirmedOnly = filterAndSortReports(reports, {
    typeFilter: 'all',
    statusFilter: 'confirmed',
    sortOrder: 'oldest',
  });
  assert.deepEqual(
    confirmedOnly.map((r) => r.id),
    ['2'],
  );
});

test('DemoProvider verifyReport, dismissReport, and getSourcesHealth work deterministically', async () => {
  const demo = new DemoProvider();
  const health = await demo.getSourcesHealth();
  assert.equal(health.data.length, 5);
  assert.equal(health.data.filter((s) => s.status === 'degraded').length, 1);

  const verified = await demo.verifyReport('demo-report-fog-52');
  assert.equal(getReportStatus(verified), 'confirmed');
  assert.equal(verified.verified, true);

  const dismissed = await demo.dismissReport('demo-report-obstacle-85');
  assert.equal(getReportStatus(dismissed), 'dismissed');

  const stats = await demo.getAdminStats();
  assert.ok(stats.data.reports_24h >= 5);
  assert.ok(stats.data.reports_by_type);
});

test('formatLastSuccess formats minute ages', () => {
  const now = Date.parse('2026-12-18T10:00:00.000Z');
  assert.equal(formatLastSuccess('2026-12-18T09:42:00.000Z', now), 'last success 18 min ago');
});
