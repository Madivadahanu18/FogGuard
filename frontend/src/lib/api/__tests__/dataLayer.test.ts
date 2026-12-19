import assert from 'node:assert/strict';
import test from 'node:test';
import { createApiClient, NetworkError, ServerError, TimeoutError } from '@/lib/api/apiClient';
import { DEMO_ROUTE } from '@/lib/api/demoFixtures';
import { DemoProvider } from '@/lib/api/DemoProvider';
import { LiveProvider } from '@/lib/api/LiveProvider';
import { selectProvider } from '@/lib/api/useProvider';
import { CacheStore, createMemoryCacheBackend } from '@/lib/cache/cacheStore';
import { formatRelativeAge } from '@/lib/cache/formatAge';
import { useAppStore } from '@/store';

test('apiClient retries once on network error and succeeds on retry', async () => {
  let attempts = 0;
  const client = createApiClient({
    baseUrl: 'https://api.example.com/',
    fetchImpl: async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new TypeError('Failed to fetch');
      }
      return new Response(
        JSON.stringify([{ name: 'Vijayawada', lat: 16.5, lon: 80.6, country_code: 'IN' }]),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        },
      );
    },
  });

  const data = await client.get<Array<{ name: string }>>('/api/geocode?q=Vijayawada');
  assert.equal(attempts, 2);
  assert.equal(data[0]?.name, 'Vijayawada');
});

test('apiClient throws NetworkError when both attempts fail', async () => {
  let attempts = 0;
  const client = createApiClient({
    baseUrl: 'https://api.example.com',
    fetchImpl: async () => {
      attempts += 1;
      throw new TypeError('Network down');
    },
  });

  await assert.rejects(
    () => client.get('/api/geocode?q=test'),
    (err: unknown) => err instanceof NetworkError,
  );
  assert.equal(attempts, 2);
});

test('apiClient throws ServerError without retrying on HTTP 500 and extracts FastAPI error envelope', async () => {
  let attempts = 0;
  const client = createApiClient({
    baseUrl: 'https://api.example.com',
    fetchImpl: async () => {
      attempts += 1;
      return new Response(
        JSON.stringify({
          error: {
            code: 'DB_UNAVAILABLE',
            message: 'Database temporarily unavailable.',
          },
        }),
        {
          status: 503,
          headers: { 'content-type': 'application/json' },
        },
      );
    },
  });

  await assert.rejects(
    () => client.get('/api/admin/stats'),
    (err: unknown) =>
      err instanceof ServerError &&
      err.status === 503 &&
      err.message === 'Database temporarily unavailable.',
  );
  assert.equal(attempts, 1);
});

test('apiClient throws TimeoutError when request exceeds timeoutMs', async () => {
  const client = createApiClient({
    baseUrl: 'https://api.example.com',
    timeoutMs: 25,
    fetchImpl: (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      }),
  });

  await assert.rejects(
    () => client.get('/api/geocode?q=slow'),
    (err: unknown) => err instanceof TimeoutError && err.timeoutMs === 25,
  );
});

test('apiClient handles 204 No Content cleanly', async () => {
  const client = createApiClient({
    baseUrl: 'https://api.example.com',
    fetchImpl: async () => new Response(null, { status: 204 }),
  });

  const result = await client.post<void>('/api/telemetry', {
    device_id: 'dev-1',
    lat: 16.5,
    lon: 80.6,
    speed_kmh: 40,
    heading: 90,
  });
  assert.equal(result, undefined);
});

test('LiveProvider saves successful GET responses and falls back to stale cache on failure', async () => {
  const memoryBackend = createMemoryCacheBackend();
  const cache = new CacheStore(memoryBackend);
  let shouldFail = false;

  const client = createApiClient({
    baseUrl: 'https://api.example.com',
    fetchImpl: async () => {
      if (shouldFail) {
        throw new TypeError('Offline');
      }
      return new Response(
        JSON.stringify([
          {
            segment_id: 'seg-1',
            index: 0,
            visibility_m: 140,
            level: 'dense',
            advisory_speed_kmh: 60,
            confidence: 'high',
            sources: ['open-meteo'],
            updated_at: '2026-12-18T03:00:00.000Z',
            coordinates: [
              [16.5, 80.6],
              [16.52, 80.58],
            ],
          },
        ]),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        },
      );
    },
  });

  const provider = new LiveProvider(client, cache);

  // First call succeeds -> live result + written to cache
  const liveResult = await provider.getRouteSegments('route-123');
  assert.equal(liveResult.stale, false);
  assert.equal(liveResult.source, 'live');
  assert.equal(liveResult.data.length, 1);

  const stored = await cache.read('route-segments:route-123');
  assert.ok(stored);
  assert.equal(stored.key, 'route-segments:route-123');
  assert.equal(stored.fetched_at, liveResult.fetched_at);

  // Second call fails -> falls back to cached copy with stale=true
  shouldFail = true;
  const cachedResult = await provider.getRouteSegments('route-123');
  assert.equal(cachedResult.stale, true);
  assert.equal(cachedResult.source, 'cache');
  assert.equal(cachedResult.fetched_at, liveResult.fetched_at);
  assert.equal(cachedResult.data[0]?.segment_id, 'seg-1');
});

test('LiveProvider rejects with error and never returns simulated data when cache is empty', async () => {
  const cache = new CacheStore(createMemoryCacheBackend());
  const client = createApiClient({
    baseUrl: 'https://api.example.com',
    fetchImpl: async () => {
      throw new TypeError('Offline');
    },
  });
  const provider = new LiveProvider(client, cache);

  await assert.rejects(
    () => provider.getRouteSegments('uncached-route'),
    (err: unknown) => err instanceof NetworkError,
  );
});

test('DemoProvider returns scripted NH65 Vijayawada->Hyderabad corridor and POIs', async () => {
  const demo = new DemoProvider();
  const route = await demo.createRoute(
    { lat: 16.5062, lon: 80.648 },
    { lat: 17.385, lon: 78.4867 },
  );
  assert.equal(route.distance_km, 275);

  const segmentsRes = await demo.getRouteSegments(route.route_id);
  const segAt20 = segmentsRes.data.find((s) => (s.start_km ?? 0) <= 20 && (s.end_km ?? 0) >= 20);
  const segAt40 = segmentsRes.data.find((s) => (s.start_km ?? 0) <= 40 && (s.end_km ?? 0) >= 40);
  const segAt54 = segmentsRes.data.find((s) => (s.start_km ?? 0) <= 54 && (s.end_km ?? 0) >= 54);
  const segAt63 = segmentsRes.data.find((s) => (s.start_km ?? 0) <= 63 && (s.end_km ?? 0) >= 63);
  const segAt75 = segmentsRes.data.find((s) => (s.start_km ?? 0) <= 75 && (s.end_km ?? 0) >= 75);

  assert.equal(segAt20?.level, 'none_reported');
  assert.equal(segAt20?.confidence, 'high');
  assert.equal(segAt40?.level, 'mist');
  assert.equal(segAt40?.confidence, 'medium');
  assert.equal(segAt54?.level, 'dense');
  assert.equal(segAt54?.visibility_m, 120);
  assert.equal(segAt63?.level, 'very_dense');
  assert.equal(segAt63?.visibility_m, 40);
  assert.equal(segAt75?.level, 'moderate');

  const reportsRes = await demo.getReports({ min_lat: 16, min_lon: 78, max_lat: 18, max_lon: 81 });
  const accident = reportsRes.data.find((r) => r.type === 'accident');
  assert.ok(accident);
  assert.equal(accident.km_marker, 63);
  assert.equal(accident.confirmations, 3);
  assert.equal(accident.confirmed, true);

  const stoppedRes = await demo.getStoppedTraffic(route.route_id);
  assert.equal(stoppedRes.data[0]?.km_marker, 64.2);

  const poisRes = await demo.getPois({ lat: 16.9, lon: 80.0, radius_km: 300 });
  const hospitals = poisRes.data.filter((p) => p.type === 'hospital');
  const clinics = poisRes.data.filter((p) => p.type === 'clinic');
  const fuels = poisRes.data.filter((p) => p.type === 'fuel');
  const restAreas = poisRes.data.filter((p) => p.type === 'rest_area');
  assert.equal(hospitals.length, 4);
  assert.equal(hospitals.filter((h) => h.trauma_capable).length, 2);
  assert.equal(clinics.length, 2);
  assert.equal(fuels.length, 5);
  assert.equal(restAreas.length, 2);
  assert.ok(restAreas.every((r) => r.off_road));
  assert.equal(restAreas.filter((r) => r.verified).length, 1);

  const emergency = await demo.getEmergencyNumbers('IN');
  assert.equal(emergency.data.general, '112');
  assert.equal(emergency.data.highway_helpline, '1033');
});

test('selectProvider and store mode switching toggle between LiveProvider and DemoProvider and reset stale routes', () => {
  useAppStore.getState().setMode('demo');
  useAppStore.getState().setCurrentRoute(DEMO_ROUTE);
  assert.equal(selectProvider(useAppStore.getState().mode).kind, 'demo');

  useAppStore.getState().toggleMode();
  assert.equal(useAppStore.getState().mode, 'live');
  assert.equal(useAppStore.getState().currentRoute, null);
  assert.equal(selectProvider(useAppStore.getState().mode).kind, 'live');
});

test('LiveProvider.getPois clamps radius_km to backend max 25', async () => {
  let requestedUrl = '';
  const client = createApiClient({
    baseUrl: 'https://api.example.com',
    fetchImpl: (async (input: RequestInfo | URL) => {
      requestedUrl = String(input);
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch,
  });
  const provider = new LiveProvider(client, new CacheStore(createMemoryCacheBackend()));
  await provider.getPois({ lat: 13.08, lon: 80.27, radius_km: 300 });
  assert.ok(requestedUrl.includes('radius_km=25'));
});

test('formatRelativeAge formats minute ages cleanly', () => {
  const now = Date.parse('2026-12-18T10:00:00.000Z');
  assert.equal(formatRelativeAge('2026-12-18T09:54:00.000Z', now), 'updated 6 min ago');
  assert.equal(formatRelativeAge('2026-12-18T09:59:40.000Z', now), 'updated <1 min ago');
});
