import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRouteIndex,
  computeAdvisorySpeedKmh,
  haversineKm,
  interpolateAlongRoute,
  snapToRoute,
} from '@/lib/geo/route';

const STRAIGHT_NORTH_ROUTE: [number, number][] = [
  [16.0, 80.0],
  [16.5, 80.0],
  [17.0, 80.0],
];

test('haversineKm computes ~111.19 km per degree latitude', () => {
  const dist = haversineKm([16.0, 80.0], [17.0, 80.0]);
  assert.ok(dist > 110.5 && dist < 112.0, `Expected ~111.2 km, got ${dist}`);
});

test('snapToRoute projects point onto route and computes distanceAlongKm and side', () => {
  const index = buildRouteIndex(STRAIGHT_NORTH_ROUTE);
  const westOfRoute = snapToRoute({ lat: 16.25, lon: 79.98 }, STRAIGHT_NORTH_ROUTE);
  assert.equal(westOfRoute.side, 'LEFT');
  assert.ok(Math.abs(westOfRoute.distanceAlongKm - index.totalKm * 0.25) < 0.5);
  assert.ok(westOfRoute.lateralOffsetKm > 1.5 && westOfRoute.lateralOffsetKm < 3.0);

  const eastOfRoute = snapToRoute({ lat: 16.75, lon: 80.02 }, STRAIGHT_NORTH_ROUTE);
  assert.equal(eastOfRoute.side, 'RIGHT');
  assert.ok(Math.abs(eastOfRoute.distanceAlongKm - index.totalKm * 0.75) < 0.5);
});

test('interpolateAlongRoute clamps and moves smoothly along route', () => {
  const index = buildRouteIndex(STRAIGHT_NORTH_ROUTE);
  const mid = interpolateAlongRoute(STRAIGHT_NORTH_ROUTE, index.totalKm / 2);
  assert.ok(Math.abs(mid.lat - 16.5) < 0.01);
  assert.ok(Math.abs(mid.lon - 80.0) < 0.01);
  assert.ok(mid.headingDeg < 5 || mid.headingDeg > 355);

  const end = interpolateAlongRoute(STRAIGHT_NORTH_ROUTE, index.totalKm + 50);
  assert.equal(end.lat, 17.0);
});

test('computeAdvisorySpeedKmh follows IMD/WMO threshold rules', () => {
  assert.equal(computeAdvisorySpeedKmh(40), 25);
  assert.equal(computeAdvisorySpeedKmh(80), 35);
  assert.equal(computeAdvisorySpeedKmh(120), 60);
  assert.equal(computeAdvisorySpeedKmh(320), 80);
  assert.equal(computeAdvisorySpeedKmh(500), null);
  assert.equal(computeAdvisorySpeedKmh(1500), null);
  assert.equal(computeAdvisorySpeedKmh(null), null);
});
