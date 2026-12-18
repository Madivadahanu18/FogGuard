import { http, HttpResponse } from 'msw';
import { demoProvider } from '@/lib/api/DemoProvider';
import type { CreateReportInput, LatLon, PoiType, TelemetryInput } from '@/types/domain';

export const handlers = [
  http.get('*/api/geocode', async ({ request }) => {
    const url = new URL(request.url);
    const q = url.searchParams.get('q') ?? '';
    const result = await demoProvider.geocode(q);
    return HttpResponse.json(result.data);
  }),

  http.post('*/api/route', async ({ request }) => {
    const body = (await request.json()) as { from: LatLon; to: LatLon };
    const route = await demoProvider.createRoute(body.from, body.to);
    return HttpResponse.json(route);
  }),

  http.get('*/api/route/:routeId/segments', async ({ params }) => {
    const result = await demoProvider.getRouteSegments(String(params.routeId));
    return HttpResponse.json(result.data);
  }),

  http.get('*/api/pois', async ({ request }) => {
    const url = new URL(request.url);
    const typesParam = url.searchParams.get('types');
    const types = typesParam ? (typesParam.split(',').filter(Boolean) as PoiType[]) : undefined;
    const result = await demoProvider.getPois({
      lat: Number(url.searchParams.get('lat') ?? 0),
      lon: Number(url.searchParams.get('lon') ?? 0),
      radius_km: Number(url.searchParams.get('radius_km') ?? 20),
      types,
    });
    return HttpResponse.json(result.data);
  }),

  http.get('*/api/emergency-numbers', async ({ request }) => {
    const url = new URL(request.url);
    const countryCode = url.searchParams.get('country_code') ?? 'IN';
    const result = await demoProvider.getEmergencyNumbers(countryCode);
    return HttpResponse.json(result.data);
  }),

  http.post('*/api/reports', async ({ request }) => {
    const body = (await request.json()) as CreateReportInput;
    const report = await demoProvider.createReport(body);
    return HttpResponse.json(report, { status: 201 });
  }),

  http.get('*/api/reports', async ({ request }) => {
    const url = new URL(request.url);
    const result = await demoProvider.getReports({
      min_lat: Number(url.searchParams.get('min_lat') ?? -90),
      min_lon: Number(url.searchParams.get('min_lon') ?? -180),
      max_lat: Number(url.searchParams.get('max_lat') ?? 90),
      max_lon: Number(url.searchParams.get('max_lon') ?? 180),
    });
    return HttpResponse.json(result.data);
  }),

  http.post('*/api/reports/:id/confirm', async ({ params, request }) => {
    const body = (await request.json()) as { device_id: string };
    const report = await demoProvider.confirmReport(String(params.id), body.device_id);
    return HttpResponse.json(report);
  }),

  http.post('*/api/telemetry', async ({ request }) => {
    const body = (await request.json()) as TelemetryInput;
    await demoProvider.sendTelemetry(body);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get('*/api/route/:routeId/stopped-traffic', async ({ params }) => {
    const result = await demoProvider.getStoppedTraffic(String(params.routeId));
    return HttpResponse.json(result.data);
  }),

  http.post('*/api/share', async ({ request }) => {
    const body = (await request.json()) as { device_id: string; lat: number; lon: number };
    const share = await demoProvider.createShare(body.device_id, body.lat, body.lon);
    return HttpResponse.json(share);
  }),

  http.put('*/api/share/:id', async ({ params, request }) => {
    const body = (await request.json()) as { lat: number; lon: number };
    await demoProvider.updateShare(String(params.id), body.lat, body.lon);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get('*/api/share/:id', async ({ params }) => {
    const result = await demoProvider.getShare(String(params.id));
    return HttpResponse.json(result.data);
  }),

  http.get('*/api/admin/stats', async () => {
    const result = await demoProvider.getAdminStats();
    return HttpResponse.json(result.data);
  }),

  http.get('*/api/admin/sources-health', async () => {
    const result = await demoProvider.getSourcesHealth();
    return HttpResponse.json(result.data);
  }),

  http.post('*/api/admin/reports/:id/verify', async ({ params, request }) => {
    const key = request.headers.get('X-Admin-Key') ?? undefined;
    const report = await demoProvider.verifyReport(String(params.id), key);
    return HttpResponse.json(report);
  }),

  http.post('*/api/admin/reports/:id/dismiss', async ({ params, request }) => {
    const key = request.headers.get('X-Admin-Key') ?? undefined;
    const report = await demoProvider.dismissReport(String(params.id), key);
    return HttpResponse.json(report);
  }),
];
