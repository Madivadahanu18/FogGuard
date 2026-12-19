from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
import pytest
import respx
from fastapi.testclient import TestClient

from app.main import create_app
from app.models.schemas import LatLon, RouteRequest
from app.services.fusion import build_route_segments, fuse_segment_observations
from app.services.geocode import GeocodeService, NOMINATIM_SEARCH_URL, _NominatimRateLimiter
from app.services.open_meteo import OPEN_METEO_URL, OpenMeteoService
from app.services.routing import OSRM_BASE_URL, RoutingService
from app.services.segments import split_polyline_into_segments
from tests.test_reports_telemetry_share import FakeDatabase


@pytest.mark.asyncio
async def test_nominatim_user_agent_rate_limit_and_cache(monkeypatch: pytest.MonkeyPatch) -> None:
    db = FakeDatabase()
    sleep_calls: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        sleep_calls.append(seconds)

    monkeypatch.setattr(asyncio, "sleep", fake_sleep)

    # Simulate 0.1s elapsed between two uncached requests to trigger 1 req/s sleep
    ticks = iter([100.0, 100.0, 100.1, 101.0])
    limiter = _NominatimRateLimiter(min_interval_seconds=1.0, clock=lambda: next(ticks))
    with respx.mock(assert_all_called=True) as router:
        route = router.get(NOMINATIM_SEARCH_URL).mock(
            side_effect=[
                httpx.Response(
                    200,
                    json=[
                        {
                            "display_name": "Vijayawada, Andhra Pradesh, India",
                            "lat": "16.5062",
                            "lon": "80.6480",
                            "address": {"country_code": "in"},
                        }
                    ],
                ),
                httpx.Response(
                    200,
                    json=[
                        {
                            "display_name": "Hyderabad, Telangana, India",
                            "lat": "17.3850",
                            "lon": "78.4867",
                            "address": {"country_code": "in"},
                        }
                    ],
                ),
            ]
        )
        async with httpx.AsyncClient() as client:
            svc = GeocodeService(db=db, http_client=client, rate_limiter=limiter)
            res1 = await svc.search("Vijayawada")
            res2 = await svc.search("Hyderabad")
            # Third call hits 24h cache — zero additional HTTP requests
            res3 = await svc.search("  vijayawada  ")

    assert len(res1) == 1 and res1[0].country_code == "IN"
    assert len(res2) == 1 and res2[0].name.startswith("Hyderabad")
    assert len(res3) == 1 and res3[0].name == res1[0].name
    assert route.call_count == 2
    assert "User-Agent" in route.calls[0].request.headers
    assert "FogGuard" in route.calls[0].request.headers["User-Agent"]
    assert len(sleep_calls) == 1 and sleep_calls[0] == pytest.approx(0.9, abs=0.05)


@pytest.mark.asyncio
async def test_nominatim_stale_fallback_and_missing_cache_error() -> None:
    db = FakeDatabase()
    now = datetime.now(timezone.utc)
    db["obs_cache"].docs.append(
        {
            "key": "nom:suryapet",
            "data": [{"name": "Suryapet, Telangana", "lat": 17.14, "lon": 79.62, "country_code": "IN"}],
            "fetched_at": now - timedelta(hours=30),
            "expires_at": now - timedelta(hours=6),
        }
    )

    with respx.mock(assert_all_called=True) as router:
        router.get(NOMINATIM_SEARCH_URL).mock(side_effect=httpx.ReadTimeout("timeout"))
        async with httpx.AsyncClient() as client:
            svc = GeocodeService(db=db, http_client=client, rate_limiter=_NominatimRateLimiter(0.0))
            stale_res = await svc.search("Suryapet")
            assert len(stale_res) == 1
            assert stale_res[0].name == "Suryapet, Telangana"

            with pytest.raises(Exception) as exc_info:
                await svc.search("UnknownCityXYZ")
            assert "NOMINATIM_UNAVAILABLE" in str(getattr(exc_info.value, "code", ""))


@pytest.mark.asyncio
async def test_osrm_routing_segments_and_fusion() -> None:
    db = FakeDatabase()
    origin = LatLon(lat=17.00, lon=79.00)
    dest = LatLon(lat=17.00, lon=79.06)  # ~6.4 km east

    osrm_url = f"{OSRM_BASE_URL}/{origin.lon:.6f},{origin.lat:.6f};{dest.lon:.6f},{dest.lat:.6f}"
    def om_side_effect(request: httpx.Request) -> httpx.Response:
        lats = (request.url.params.get("latitude") or "").split(",")
        item = {
            "current": {
                "time": "2026-12-18T06:00",
                "temperature_2m": 8.0,
                "relative_humidity_2m": 97.0,
                "dew_point_2m": 7.5,
                "weather_code": 45,
                "wind_speed_10m": 4.0,
                "visibility": 150.0,
                "is_day": 1,
            },
            "hourly": {"time": ["2026-12-18T07:00"], "visibility": [180.0], "weather_code": [45]},
        }
        return httpx.Response(200, json=[item] * max(1, len(lats)))

    with respx.mock(assert_all_called=False) as router:
        osrm_route = router.get(osrm_url).mock(
            return_value=httpx.Response(
                200,
                json={
                    "routes": [
                        {
                            "distance": 6400.0,
                            "duration": 420.0,
                            "geometry": {
                                "type": "LineString",
                                "coordinates": [[79.00, 17.00], [79.03, 17.00], [79.06, 17.00]],
                            },
                        }
                    ]
                },
            )
        )
        router.get(OPEN_METEO_URL).mock(side_effect=om_side_effect)

        async with httpx.AsyncClient() as client:
            r_svc = RoutingService(db=db, http_client=client)
            summary = await r_svc.get_or_create_route(RouteRequest(from_=origin, to=dest))
            # Second call serves cached route from Mongo
            summary2 = await r_svc.get_or_create_route(RouteRequest(from_=origin, to=dest))
            assert osrm_route.call_count == 1
            assert summary.route_id == summary2.route_id
            assert summary.distance_km == pytest.approx(6.4)
            assert summary.geometry is not None and len(summary.geometry) == 3

            raw_segs = split_polyline_into_segments(summary.route_id, summary.geometry, segment_length_km=2.0)
            assert len(raw_segs) == 4
            assert raw_segs[0]["start_km"] == 0.0
            assert raw_segs[0]["end_km"] == pytest.approx(2.0, abs=0.05)

            # Inject a confirmed very_dense driver report near segment 3 (far from seg 0)
            now = datetime.now(timezone.utc)
            db["reports"].docs.append(
                {
                    "id": "rep-fog-1",
                    "device_id": "d1",
                    "type": "fog",
                    "lat": raw_segs[3]["mid_lat"],
                    "lon": raw_segs[3]["mid_lon"],
                    "location": {
                        "type": "Point",
                        "coordinates": [raw_segs[3]["mid_lon"], raw_segs[3]["mid_lat"]],
                    },
                    "visibility_class": "very_dense",
                    "confirmations": 2,
                    "status": "confirmed",
                    "dismissed": False,
                    "created_at": now,
                    "expires_at": now + timedelta(minutes=30),
                }
            )

            om_svc = OpenMeteoService(db=db, http_client=client)
            fused = await build_route_segments(db, summary.route_id, weather_service=om_svc)
            assert len(fused) == 4
            assert fused[0].level == "dense"
            assert fused[0].advisory_speed_kmh == 60
            assert fused[0].confidence == "medium"
            assert fused[3].level == "very_dense"
            assert fused[3].advisory_speed_kmh == 25
            assert fused[3].confidence == "high"
            assert "driver-report" in fused[3].sources


def test_fuse_segment_no_data_fallback() -> None:
    raw = {
        "segment_id": "r-seg-0",
        "index": 0,
        "start_km": 0.0,
        "end_km": 2.0,
        "coordinates": [[17.0, 79.0], [17.0, 79.02]],
    }
    seg = fuse_segment_observations(raw, weather=None, nearby_reports=[], now_iso="2026-12-18T00:00:00+00:00")
    assert seg.level == "no_data"
    assert seg.visibility_m is None
    assert seg.advisory_speed_kmh is None
    assert seg.confidence == "low"
    assert split_polyline_into_segments("empty", [[17.0, 79.0]]) == []


def test_route_router_endpoints_end_to_end(monkeypatch: pytest.MonkeyPatch) -> None:
    db = FakeDatabase()
    monkeypatch.setattr("app.routers.route.get_database", lambda: db)
    monkeypatch.setattr("app.services.geocode.get_database", lambda: db)
    monkeypatch.setattr("app.services.routing.get_database", lambda: db)
    monkeypatch.setattr("app.services.open_meteo.get_database", lambda: db)

    client = TestClient(create_app())
    now = datetime.now(timezone.utc)
    db["routes"].docs.append(
        {
            "route_id": "route-test-1",
            "from": {"lat": 17.0, "lon": 79.0},
            "to": {"lat": 17.0, "lon": 79.02},
            "geometry": [[17.0, 79.0], [17.0, 79.02]],
            "created_at": now,
        }
    )

    with respx.mock(assert_all_called=False) as router:
        router.get(NOMINATIM_SEARCH_URL).mock(
            return_value=httpx.Response(
                200,
                json=[{"display_name": "Nalgonda, India", "lat": "17.05", "lon": "79.26", "address": {"country_code": "in"}}],
            )
        )
        router.get(OPEN_METEO_URL).mock(side_effect=httpx.ReadTimeout("timeout"))

        g_res = client.get("/api/geocode?q=Nalgonda")
        assert g_res.status_code == 200
        assert g_res.json()[0]["name"] == "Nalgonda, India"

        seg_res = client.get("/api/route/route-test-1/segments")
        assert seg_res.status_code == 200
        assert len(seg_res.json()) >= 1
        assert seg_res.json()[0]["level"] == "no_data"


def test_distinct_routes_work_when_db_unavailable(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.services.routing.is_db_available", lambda: False)
    monkeypatch.setattr("app.routers.route.is_db_available", lambda: False)
    monkeypatch.setattr("app.services.open_meteo.is_db_available", lambda: False)

    client = TestClient(create_app())
    chennai_bengaluru = f"{OSRM_BASE_URL}/80.270700,13.082700;77.594600,12.971600"
    mumbai_pune = f"{OSRM_BASE_URL}/72.877700,19.076000;73.856700,18.520400"

    with respx.mock(assert_all_called=True) as router:
        router.get(chennai_bengaluru).mock(
            return_value=httpx.Response(
                200,
                json={
                    "routes": [
                        {
                            "distance": 346000.0,
                            "duration": 21000.0,
                            "geometry": {
                                "type": "LineString",
                                "coordinates": [[80.2707, 13.0827], [79.1325, 12.9165], [77.5946, 12.9716]],
                            },
                        }
                    ]
                },
            )
        )
        router.get(mumbai_pune).mock(
            return_value=httpx.Response(
                200,
                json={
                    "routes": [
                        {
                            "distance": 148000.0,
                            "duration": 9600.0,
                            "geometry": {
                                "type": "LineString",
                                "coordinates": [[72.8777, 19.0760], [73.3670, 18.7980], [73.8567, 18.5204]],
                            },
                        }
                    ]
                },
            )
        )
        router.get(OPEN_METEO_URL).mock(side_effect=httpx.ReadTimeout("timeout"))

        r1 = client.post(
            "/api/route",
            json={"from": {"lat": 13.0827, "lon": 80.2707}, "to": {"lat": 12.9716, "lon": 77.5946}},
        )
        r2 = client.post(
            "/api/route",
            json={"from": {"lat": 19.0760, "lon": 72.8777}, "to": {"lat": 18.5204, "lon": 73.8567}},
        )
        assert r1.status_code == 200 and r2.status_code == 200
        assert r1.json()["route_id"] != r2.json()["route_id"]
        assert r1.json()["distance_km"] == pytest.approx(346.0)
        assert r2.json()["distance_km"] == pytest.approx(148.0)

        s1 = client.get(f"/api/route/{r1.json()['route_id']}/segments")
        s2 = client.get(f"/api/route/{r2.json()['route_id']}/segments")
        assert s1.status_code == 200 and s2.status_code == 200
        assert len(s1.json()) > len(s2.json())
