import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkReportRateLimit,
  createMemoryRateLimitStorage,
  recordReportTimestamp,
} from '@/features/reports/reportRateLimit';
import {
  canConfirmReport,
  checkGpsAccuracyForReport,
  formatExpiryCountdown,
} from '@/features/reports/reportUtils';
import { createMemoryQueueStorage, OfflineReportQueue } from '@/lib/cache/offlineReportQueue';
import { parseSpokenReport } from '@/lib/speech/voiceReport';
import type { Report } from '@/types/domain';

test('checkGpsAccuracyForReport blocks reports when accuracy > 200 m or GPS missing', () => {
  assert.equal(checkGpsAccuracyForReport(null).ok, false);
  const bad = checkGpsAccuracyForReport({ accuracy_m: 260 });
  assert.equal(bad.ok, false);
  assert.match(bad.reason ?? '', /260 m/);

  assert.equal(checkGpsAccuracyForReport({ accuracy_m: 18 }).ok, true);
  assert.equal(checkGpsAccuracyForReport({ accuracy_m: 200 }).ok, true);
});

test('rate limiter allows max 5 reports per 10 minutes per device and resets after 10 minutes', () => {
  const storage = createMemoryRateLimitStorage();
  const t0 = 1_700_000_000_000;

  for (let i = 0; i < 5; i += 1) {
    const check = checkReportRateLimit('dev-a', t0 + i * 10_000, storage);
    assert.equal(check.allowed, true);
    recordReportTimestamp('dev-a', t0 + i * 10_000, storage);
  }

  const sixth = checkReportRateLimit('dev-a', t0 + 60_000, storage);
  assert.equal(sixth.allowed, false);
  assert.equal(sixth.remaining, 0);
  assert.match(sixth.message ?? '', /max 5 reports per 10 minutes/i);

  // Different device is independent
  assert.equal(checkReportRateLimit('dev-b', t0 + 60_000, storage).allowed, true);

  // After 10 minutes + 1s, oldest slots expire
  assert.equal(checkReportRateLimit('dev-a', t0 + 10 * 60_000 + 1_000, storage).allowed, true);
});

test('canConfirmReport enforces creator exclusion and 1 km proximity', () => {
  const report: Report = {
    id: 'rep-1',
    device_id: 'device-creator',
    type: 'fog',
    lat: 16.9,
    lon: 80.1,
    confirmations: 1,
    confirmed: false,
    created_at: new Date().toISOString(),
  };

  // Hidden on creator device
  assert.equal(canConfirmReport(report, 'device-creator', { lat: 16.9, lon: 80.1 }).allowed, false);

  // Allowed on second device within 1 km (~220 m away)
  assert.equal(canConfirmReport(report, 'device-other', { lat: 16.902, lon: 80.1 }).allowed, true);

  // Blocked on second device > 1 km away (~2.2 km away)
  const tooFar = canConfirmReport(report, 'device-other', { lat: 16.92, lon: 80.1 });
  assert.equal(tooFar.allowed, false);
  assert.match(tooFar.reason ?? '', /within 1 km/i);
});

test('formatExpiryCountdown displays minutes remaining cleanly', () => {
  const now = Date.parse('2026-12-18T10:30:00.000Z');
  const created7MinAgo = '2026-12-18T10:23:00.000Z';
  assert.equal(formatExpiryCountdown(created7MinAgo, undefined, now), 'expires in 23 min');
});

test('OfflineReportQueue enqueues offline reports and flushes when back online', async () => {
  const queue = new OfflineReportQueue(createMemoryQueueStorage());
  await queue.enqueue({
    device_id: 'dev-1',
    type: 'obstacle',
    lat: 16.9,
    lon: 80.1,
  });
  await queue.enqueue({
    device_id: 'dev-1',
    type: 'animal',
    lat: 16.91,
    lon: 80.11,
  });

  assert.equal((await queue.list()).length, 2);

  const sentTypes: string[] = [];
  const res = await queue.flush(async (input) => {
    sentTypes.push(input.type);
  });
  assert.equal(res.sentCount, 2);
  assert.equal(res.remaining.length, 0);
  assert.deepEqual(sentTypes, ['obstacle', 'animal']);
  assert.equal((await queue.list()).length, 0);
});

test('parseSpokenReport maps all 5 report categories and voice confirmations', () => {
  const accident = parseSpokenReport('report accident');
  assert.equal(accident.type, 'accident');
  assert.equal(accident.confirmationText, 'Accident reported at your location.');

  assert.equal(parseSpokenReport('stopped vehicle ahead').type, 'stopped_vehicle');
  assert.equal(parseSpokenReport('obstacle on lane').type, 'obstacle');
  assert.equal(parseSpokenReport('animal crossing').type, 'animal');

  const fog = parseSpokenReport('very dense fog');
  assert.equal(fog.type, 'fog');
  assert.equal(fog.visibility_class, 'very_dense');
});
