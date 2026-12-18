import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateDriveContext } from '@/features/drive/hazardEngine';
import {
  DEMO_EMERGENCY_NUMBERS_IN,
  DEMO_POIS,
  DEMO_REPORTS,
  DEMO_ROUTE,
  DEMO_SEGMENTS,
  DEMO_STOPPED_TRAFFIC,
  DEMO_UPDATED_AT,
  interpolateNh65Coord,
} from '@/lib/api/demoFixtures';
import { VoiceAlertController, type SpeechBackend } from '@/lib/speech/voiceAlerts';
import { snapToRoute } from '@/lib/geo/route';

function evalAtKm(km: number) {
  const coord = interpolateNh65Coord(km);
  const egoKm = snapToRoute(coord, DEMO_ROUTE.geometry ?? []).distanceAlongKm;

  return evaluateDriveContext({
    egoKm,
    geometry: DEMO_ROUTE.geometry ?? [],
    segments: DEMO_SEGMENTS,
    reports: DEMO_REPORTS,
    stoppedTraffic: DEMO_STOPPED_TRAFFIC,
    pois: DEMO_POIS,
    emergencyNumbers: DEMO_EMERGENCY_NUMBERS_IN,
    fetchedAt: DEMO_UPDATED_AT,
    stale: false,
  });
}

test('hazardEngine progresses mist -> dense -> very_dense -> accident -> stopped_traffic along NH65 demo', () => {
  const step1 = evalAtKm(33.5);
  assert.equal(step1.primaryHazard?.fogLevel, 'mist');

  const step2 = evalAtKm(46.5);
  assert.equal(step2.primaryHazard?.fogLevel, 'dense');
  assert.equal(step2.effectiveAdvisorySpeedKmh, 60);

  const step3 = evalAtKm(58.5);
  assert.equal(step3.primaryHazard?.fogLevel, 'very_dense');
  assert.equal(step3.effectiveAdvisorySpeedKmh, 25);

  const step4 = evalAtKm(61.0);
  assert.equal(step4.primaryHazard?.kind, 'incident');
  assert.equal(step4.primaryHazard?.incidentType, 'accident');

  const step5 = evalAtKm(63.0);
  assert.equal(step5.primaryHazard?.kind, 'stopped_traffic');
});

test('VoiceAlertController announces at 2km, prevents repeats within 60s, and stopped traffic interrupts', () => {
  const spoken: Array<{ text: string; lang: string }> = [];
  let cancelCount = 0;
  const fakeBackend: SpeechBackend = {
    getVoices: () => [{ lang: 'en-IN' }],
    speak: (text, lang) => spoken.push({ text, lang }),
    cancel: () => {
      cancelCount += 1;
    },
  };

  const controller = new VoiceAlertController(fakeBackend);
  const denseHazard = {
    id: 'fog:dense:480',
    kind: 'fog_zone' as const,
    fogLevel: 'dense' as const,
    title: 'DENSE FOG',
    distanceAheadKm: 1.9,
    visibilityM: 120,
    advisorySpeedKmh: 60,
    confidence: 'high' as const,
    updatedAt: DEMO_UPDATED_AT,
    isCurrentZone: false,
  };

  const first = controller.maybeAnnounce(denseHazard, {
    enabled: true,
    lang: 'hi-IN',
    nowMs: 10_000,
  });
  assert.ok(first);
  assert.equal(first.langUsed, 'en-IN'); // fell back to English because hi-IN voice missing
  assert.match(first.text, /Dense fog in two kilometres/i);

  // Within 60s at 500m -> suppressed (no repeat within 60s)
  const suppressed = controller.maybeAnnounce(
    { ...denseHazard, distanceAheadKm: 0.45 },
    { enabled: true, lang: 'en-IN', nowMs: 25_000 },
  );
  assert.equal(suppressed, null);

  // After 60s at 500m -> allowed
  const second = controller.maybeAnnounce(
    { ...denseHazard, distanceAheadKm: 0.45 },
    { enabled: true, lang: 'en-IN', nowMs: 75_000 },
  );
  assert.ok(second);
  assert.match(second.text, /five hundred metres/i);

  // Stopped traffic interrupts
  const stopped = controller.maybeAnnounce(
    {
      id: 'stopped:demo-stopped-64',
      kind: 'stopped_traffic',
      title: 'TRAFFIC STOPPED',
      distanceAheadKm: 0.8,
      visibilityM: 40,
      advisorySpeedKmh: 25,
      confidence: 'high',
      updatedAt: DEMO_UPDATED_AT,
      isCurrentZone: false,
    },
    { enabled: true, lang: 'en-IN', nowMs: 80_000 },
  );
  assert.ok(stopped);
  assert.equal(stopped.interrupted, true);
  assert.equal(cancelCount, 1);
  assert.match(spoken[spoken.length - 1]?.text ?? '', /Traffic stopped ahead/i);
});

test('20x demo simulation announces mist, dense, very_dense, accident, stopped traffic in order with zero repeats', () => {
  const spoken: string[] = [];
  const controller = new VoiceAlertController({
    getVoices: () => [{ lang: 'en-IN' }],
    speak: (text) => spoken.push(text),
    cancel: () => undefined,
  });

  // 75 km/h * 20x * 0.2s / 3600 = 0.08333 km per 200ms tick
  const kmPerTick = (75 / 3600) * 20 * 0.2;
  let nowMs = 0;

  for (let km = 0; km <= 64.5; km += kmPerTick) {
    const ctx = evalAtKm(km);
    controller.maybeAnnounce(ctx.primaryHazard, {
      enabled: true,
      lang: 'en-IN',
      nowMs,
    });
    nowMs += 200;
  }

  assert.equal(
    spoken.length,
    6,
    `Expected 6 unique announcements, got ${spoken.length}: ${spoken.join(' | ')}`,
  );
  assert.match(spoken[0], /Mist in two kilometres/i);
  assert.match(spoken[1], /Dense fog in two kilometres/i);
  assert.match(spoken[2], /Very dense fog in two kilometres/i);
  assert.match(spoken[3], /Confirmed accident in two kilometres/i);
  assert.match(spoken[4], /Traffic stopped ahead/i);
  assert.match(spoken[5], /Moderate fog in two kilometres/i);
});
