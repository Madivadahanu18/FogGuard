"""Tests for Open-Meteo service, fog_likely rules, batch chunking, and /api/weather."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
import pytest
import respx
from fastapi.testclient import TestClient

from app.core.errors import ApiError
from app.core.fog import is_fog_likely, map_weather_code_text
from app.main import create_app
from app.services.open_meteo import OPEN_METEO_URL, OpenMeteoService, build_cache_key


class _MemoryCollection:
    def __init__(self) -> None:
        self.docs: dict[str, dict[str, Any]] = {}

    async def find_one(self, query: dict[str, Any]) -> dict[str, Any] | None:
        key = query.get("key") or query.get("source")
        return self.docs.get(key) if key is not None else None

    async def update_one(self, query: dict[str, Any], update: dict[str, Any], upsert: bool = False):
        key = query.get("key") or query.get("source")
        assert key is not None
        payload = update.get("$set", {})
        existing = self.docs.get(key)
        if existing is None and not upsert:
            return
        merged = dict(existing) if existing else {}
        merged.update(payload)
        self.docs[key] = merged


class _FakeDb:
    def __init__(self) -> None:
        self.obs_cache = _MemoryCollection()
        self.source_health = _MemoryCollection()

    def __getitem__(self, name: str) -> _MemoryCollection:
        if name == "obs_cache":
            return self.obs_cache
        if name == "source_health":
            return self.source_health
        raise KeyError(name)


def _sample_open_meteo_item(
    visibility_m: float = 180.0,
    weather_code: int = 45,
    temp_c: float = 9.0,
    rh: float = 97.0,
    dew_c: float = 8.4,
) -> dict[str, Any]:
    return {
        "latitude": 16.5,
        "longitude": 80.65,
        "current": {
            "time": "2026-12-18T06:00",
            "temperature_2m": temp_c,
            "relative_humidity_2m": rh,
            "dew_point_2m": dew_c,
            "weather_code": weather_code,
            "wind_speed_10m": 4.2,
            "visibility": visibility_m,
            "is_day": 1,
        },
        "hourly": {
            "time": [f"2026-12-18T{h:02d}:00" for h in range(6, 18)],
            "visibility": [visibility_m + i * 20 for i in range(12)],
            "weather_code": [weather_code] * 12,
        },
    }


@pytest.mark.parametrize(
    ("code", "rh", "temp", "dew", "expected"),
    [
        (45, 60.0, 20.0, 10.0, True),
        (48, 70.0, 15.0, 5.0, True),
        (3, 95.0, 10.0, 9.0, True),
        (0, 98.0, 5.5, 4.8, True),
        (3, 94.9, 10.0, 9.5, False),
        (3, 96.0, 12.0, 10.5, False),
        (0, 50.0, 25.0, 14.0, False),
    ],
)
def test_is_fog_likely_rules(code, rh, temp, dew, expected):
    assert is_fog_likely(code, rh, temp, dew) is expected


def test_map_weather_code_text_labels():
    assert map_weather_code_text(0) == "Clear sky"
    assert map_weather_code_text(2) == "Partly cloudy"
    assert map_weather_code_text(3) == "Overcast"
    assert map_weather_code_text(45) == "Fog"
    assert map_weather_code_text(48) == "Depositing rime fog"
    assert map_weather_code_text(53) == "Drizzle"
    assert map_weather_code_text(61) == "Rain"
    assert map_weather_code_text(80) == "Showers"
    assert map_weather_code_text(95) == "Thunderstorm"


@pytest.mark.asyncio
async def test_get_point_normal_and_cache_hit_logging(caplog):
    fake_db = _FakeDb()
    with respx.mock(assert_all_called=True) as mock:
        route = mock.get(OPEN_METEO_URL).respond(200, json=_sample_open_meteo_item())
        async with httpx.AsyncClient() as client:
            svc = OpenMeteoService(db=fake_db, http_client=client)
            first = await svc.get_point(16.5062, 80.6480)
            assert first.source == "open-meteo"
            assert first.stale is False
            assert first.fog_level == "dense"
            assert first.fog_likely is True
            assert first.weather_text == "Fog"
            assert len(first.hourly) == 12
            assert fake_db.source_health.docs["open-meteo"]["status"] == "ok"

            with caplog.at_level(logging.INFO, logger="fogguard.open_meteo"):
                second = await svc.get_point(16.5062, 80.6480)

        assert route.call_count == 1
        assert second.stale is False
        assert "cache hit" in caplog.text


@pytest.mark.asyncio
async def test_get_many_batches_in_chunks_of_50():
    fake_db = _FakeDb()
    # Build 105 distinct grid coordinates so we expect chunks of 50, 50, and 5
    points = [(16.0 + (i // 20) * 0.1, 78.0 + (i % 20) * 0.1) for i in range(105)]

    def _batch_handler(request: httpx.Request) -> httpx.Response:
        lats = request.url.params["latitude"].split(",")
        lons = request.url.params["longitude"].split(",")
        assert len(lats) == len(lons)
        assert len(lats) <= 50
        items = [_sample_open_meteo_item(visibility_m=1500.0, weather_code=0, rh=50.0, dew_c=4.0) for _ in lats]
        return httpx.Response(200, json=items if len(items) > 1 else items[0])

    with respx.mock(assert_all_called=True) as mock:
        route = mock.get(OPEN_METEO_URL).mock(side_effect=_batch_handler)
        async with httpx.AsyncClient() as client:
            svc = OpenMeteoService(db=fake_db, http_client=client)
            results = await svc.get_many(points)

    assert route.call_count == 3
    assert len(results) == 105
    assert results[0].fog_level == "none_reported"


@pytest.mark.asyncio
async def test_get_point_timeout_falls_back_to_stale_cache_then_errors_when_empty():
    fake_db = _FakeDb()
    key = build_cache_key(16.5062, 80.6480)
    stale_weather = {
        "lat": 16.5062,
        "lon": 80.6480,
        "observed_at": "2026-12-18T05:00",
        "temperature_c": 11.0,
        "relative_humidity": 96.0,
        "dew_point_c": 10.5,
        "wind_speed_kmh": 3.0,
        "weather_code": 45,
        "weather_text": "Fog",
        "is_day": False,
        "visibility_m": 40.0,
        "fog_level": "very_dense",
        "fog_likely": True,
        "hourly": [],
        "source": "open-meteo",
        "fetched_at": "2026-12-18T05:01:00+00:00",
        "stale": False,
    }
    fake_db.obs_cache.docs[key] = {
        "key": key,
        "data": stale_weather,
        "expires_at": datetime.now(timezone.utc) - timedelta(minutes=5),
    }

    with respx.mock() as mock:
        mock.get(OPEN_METEO_URL).mock(side_effect=httpx.ReadTimeout("timed out"))
        async with httpx.AsyncClient() as client:
            svc = OpenMeteoService(db=fake_db, http_client=client)
            fallback = await svc.get_point(16.5062, 80.6480)
            assert fallback.stale is True
            assert fallback.visibility_m == 40.0
            assert fake_db.source_health.docs["open-meteo"]["status"] == "degraded"

            # Uncached location must fail rather than inventing data
            with pytest.raises(ApiError) as exc_info:
                await svc.get_point(28.6139, 77.2090)
            assert exc_info.value.status_code == 502
            assert fake_db.source_health.docs["open-meteo"]["status"] == "down"


def test_weather_route_returns_expected_json(monkeypatch):
    monkeypatch.setenv("MONGODB_URI", "mongodb+srv://u:p@c.example.net/")
    from app.config import get_settings

    get_settings.cache_clear()
    fake_db = _FakeDb()

    with respx.mock() as mock:
        mock.get(OPEN_METEO_URL).respond(200, json=_sample_open_meteo_item())
        with monkeypatch.context() as mp:
            mp.setattr("app.services.open_meteo.get_database", lambda: fake_db)
            app = create_app()
            client = TestClient(app)
            res = client.get("/api/weather?lat=16.5062&lon=80.6480")
            assert res.status_code == 200
            body = res.json()
            assert body["source"] == "open-meteo"
            assert body["stale"] is False
            assert body["fog_likely"] is True
            assert body["weather_text"] == "Fog"
            assert len(body["hourly"]) == 12
