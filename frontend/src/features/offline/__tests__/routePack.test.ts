import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMemoryPackStorage,
  formatPackBytes,
  formatSavedTime,
  loadRoutePack,
  saveRoutePack,
} from '@/features/offline/routePack';
import {
  DEMO_EMERGENCY_NUMBERS_IN,
  DEMO_POIS,
  DEMO_REPORTS,
  DEMO_ROUTE,
  DEMO_SEGMENTS,
  DEMO_UPDATED_AT,
} from '@/lib/api/demoFixtures';

test('saveRoutePack filters POIs to 5 km corridor, computes size, and loads from storage', async () => {
  const storage = createMemoryPackStorage();
  const poisWithFar = [
    ...DEMO_POIS,
    {
      id: 'far-outside-5km',
      name: 'Distant Service Station',
      type: 'fuel' as const,
      lat: 17.6,
      lon: 81.5,
      off_road: true,
      verified: true,
    },
  ];

  const saved = await saveRoutePack(
    {
      route: DEMO_ROUTE,
      segments: DEMO_SEGMENTS,
      segments_fetched_at: DEMO_UPDATED_AT,
      pois: poisWithFar,
      emergencyNumbers: DEMO_EMERGENCY_NUMBERS_IN,
      reports: DEMO_REPORTS,
    },
    storage,
  );

  assert.ok(saved.sizeBytes > 1000);
  assert.equal(
    saved.pois.some((p) => p.id === 'far-outside-5km'),
    false,
  );
  assert.equal(saved.pois.length, DEMO_POIS.length);

  const loaded = await loadRoutePack(storage);
  assert.ok(loaded);
  assert.equal(loaded.route.route_id, DEMO_ROUTE.route_id);
  assert.equal(loaded.segments.length, DEMO_SEGMENTS.length);
  assert.equal(loaded.emergencyNumbers.general, '112');
});

test('formatPackBytes and formatSavedTime return readable labels', () => {
  assert.equal(formatPackBytes(512), '512 B');
  assert.equal(formatPackBytes(15_360), '15 KB');
  const formatted = formatSavedTime('2026-12-18T05:12:00.000Z');
  assert.match(formatted, /\d{1,2}:\d{2}\s?(AM|PM)/);
});
