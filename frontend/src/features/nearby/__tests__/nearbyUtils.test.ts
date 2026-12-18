import assert from 'node:assert/strict';
import test from 'node:test';
import { buildNavigateUrl, buildTelUrl, enrichAndFilterPois } from '@/features/nearby/nearbyUtils';
import { DEMO_POIS, DEMO_ROUTE } from '@/lib/api/demoFixtures';
import type { Poi } from '@/types/domain';

test('medical tab sorts trauma_capable hospitals first and labels clinics separately', () => {
  const results = enrichAndFilterPois(DEMO_POIS, {
    tab: 'medical',
    userPosition: { lat: 16.5062, lon: 80.648 },
    routeGeometry: DEMO_ROUTE.geometry,
  });

  assert.equal(results.length, 6); // 4 hospitals + 2 clinics
  assert.equal(results[0]?.poi.trauma_capable, true);
  assert.equal(results[0]?.categoryLabel, 'Trauma care');
  assert.equal(results[1]?.poi.trauma_capable, true);
  assert.equal(results[1]?.categoryLabel, 'Trauma care');
  assert.equal(results[2]?.poi.type, 'hospital');
  assert.equal(results[2]?.categoryLabel, 'Hospital');
  assert.equal(results[4]?.poi.type, 'clinic');
  assert.equal(results[4]?.categoryLabel, 'Clinic — minor care');
});

test('stops tab strictly excludes non-off-road items and items outside 5 km corridor', () => {
  const withOnRoadShoulder: Poi[] = [
    ...DEMO_POIS,
    {
      id: 'bad-shoulder-fuel',
      name: 'Road Shoulder Tanker',
      type: 'fuel',
      lat: 16.78,
      lon: 80.28,
      off_road: false,
      verified: false,
    },
    {
      id: 'far-away-rest',
      name: 'Far Off-Route Plaza',
      type: 'rest_area',
      lat: 17.5,
      lon: 81.2,
      off_road: true,
      verified: true,
    },
  ];

  const stops = enrichAndFilterPois(withOnRoadShoulder, {
    tab: 'stops',
    userPosition: { lat: 16.5062, lon: 80.648 },
    routeGeometry: DEMO_ROUTE.geometry,
    corridorKm: 5,
  });

  assert.equal(
    stops.some((s) => s.poi.id === 'bad-shoulder-fuel'),
    false,
  );
  assert.equal(
    stops.some((s) => s.poi.id === 'far-away-rest'),
    false,
  );
  assert.ok(stops.every((s) => s.poi.off_road === true));
  assert.equal(stops.filter((s) => s.poi.verified).length, 6); // 5 fuels + 1 verified rest area
  assert.equal(stops.filter((s) => !s.poi.verified).length, 1); // 1 unverified rest area
});

test('police tab and URL helpers build valid tel: and Maps links', () => {
  const police = enrichAndFilterPois(DEMO_POIS, {
    tab: 'police',
    userPosition: { lat: 16.5062, lon: 80.648 },
    routeGeometry: DEMO_ROUTE.geometry,
  });

  assert.equal(police.length, 2);
  assert.equal(police[0]?.telUrl, 'tel:100');
  assert.equal(buildTelUrl('+91 866-247-0108'), 'tel:+918662470108');
  assert.equal(
    buildNavigateUrl(16.955, 80.025),
    'https://www.google.com/maps/dir/?api=1&destination=16.955,80.025',
  );
});
