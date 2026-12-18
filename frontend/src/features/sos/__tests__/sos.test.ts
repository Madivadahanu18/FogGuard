import assert from 'node:assert/strict';
import test from 'node:test';
import { computeAccelerationMagnitude, CrashDetector } from '@/features/sos/crash';
import { loadEmergencyContacts, saveEmergencyContacts } from '@/features/sos/emergencyContacts';
import { buildSosSmsBody, buildSosSmsUrl, formatUpdatedSecAgo } from '@/features/sos/sosUtils';

test('CrashDetector triggers when acceleration > 35 m/s^2 and speed drops < 5 km/h within 10s', () => {
  const detector = new CrashDetector();
  assert.ok(computeAccelerationMagnitude({ x: 30, y: 20, z: 10 }) > 35);

  // Normal driving -> no trigger
  assert.equal(
    detector.evaluateSample({ accel: { x: 1, y: 2, z: 9.8 }, speedKmh: 65, nowMs: 1_000 }),
    false,
  );

  // Impact > 35 m/s^2 while still moving -> arms detector
  assert.equal(
    detector.evaluateSample({ accel: { x: 32, y: 20, z: 10 }, speedKmh: 45, nowMs: 2_000 }),
    false,
  );

  // Speed drops below 5 km/h 4 seconds later -> triggers crash
  assert.equal(
    detector.evaluateSample({ accel: { x: 0.5, y: 0.2, z: 9.8 }, speedKmh: 2, nowMs: 6_000 }),
    true,
  );

  // Does not re-trigger repeatedly without reset
  assert.equal(
    detector.evaluateSample({ accel: { x: 0.5, y: 0.2, z: 9.8 }, speedKmh: 0, nowMs: 7_000 }),
    false,
  );
});

test('CrashDetector does not trigger if speed stays >= 5 km/h past 10s window', () => {
  const detector = new CrashDetector();
  assert.equal(
    detector.evaluateSample({ accel: { x: 40, y: 0, z: 0 }, speedKmh: 60, nowMs: 1_000 }),
    false,
  );
  // 12s later (past 10s window), speed drops -> should not trigger from old bump
  assert.equal(
    detector.evaluateSample({ accel: { x: 0, y: 0, z: 9.8 }, speedKmh: 0, nowMs: 13_000 }),
    false,
  );
});

test('emergency contacts storage enforces max 3 contacts', () => {
  const map = new Map<string, string>();
  const storage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };

  saveEmergencyContacts(
    [
      { id: '1', name: 'Asha', phone: '+919876543210' },
      { id: '2', name: 'Ravi', phone: '+919876543211' },
      { id: '3', name: 'Kiran', phone: '+919876543212' },
      { id: '4', name: 'Extra', phone: '+919876543213' },
    ],
    storage,
  );

  const loaded = loadEmergencyContacts(storage);
  assert.equal(loaded.length, 3);
  assert.equal(loaded[2]?.name, 'Kiran');
});

test('buildSosSmsUrl formats required FogGuard SOS message and numbers', () => {
  const date = new Date(2026, 11, 18, 6, 45, 0);
  const body = buildSosSmsBody({ lat: 16.91234, lon: 80.08765, accuracy_m: 14.4 }, date);
  assert.equal(
    body,
    'FogGuard SOS: I need help. My location: https://maps.google.com/?q=16.91234,80.08765 (accuracy 14 m, time 06:45)',
  );

  const url = buildSosSmsUrl(
    [
      { id: '1', name: 'Asha', phone: '+91 98765-43210' },
      { id: '2', name: 'Ravi', phone: '+919876543211' },
    ],
    { lat: 16.91234, lon: 80.08765, accuracy_m: 14.4 },
    date,
  );
  assert.ok(url.startsWith('sms:+919876543210,+919876543211?body='));
  assert.ok(decodeURIComponent(url).includes('https://maps.google.com/?q=16.91234,80.08765'));
});

test('formatUpdatedSecAgo formats seconds and minutes cleanly', () => {
  const now = Date.parse('2026-12-18T10:00:30.000Z');
  assert.equal(formatUpdatedSecAgo('2026-12-18T10:00:12.000Z', now), 'updated 18 sec ago');
  assert.equal(formatUpdatedSecAgo('2026-12-18T09:59:15.000Z', now), 'updated 1 min 15 sec ago');
});
