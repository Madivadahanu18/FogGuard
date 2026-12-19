"""Tests for Overpass parsing, trauma/off_road/verification rules, caching, and emergency numbers."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
import pytest
import respx
from fastapi.testclient import TestClient

from app.main import create_app
from app.services.overpass import (
    OVERPASS_URL,
    OverpassService,
    build_pois_cache_key,
    parse_overpass_elements,
)


class _FakeCursor:
    def __init__(self, docs: list[dict[str, Any]]) -> None:
        self._docs = docs

    async def to_list(self, length: int | None = None) -> list[dict[str, Any]]:
        return self._docs[:length] if length is not None else self._docs


class _FakeCollection:
    def __init__(self, docs: dict[str, dict[str, Any]] | None = None) -> None:
        self.docs = docs or {}

    async def find_one(self, query: dict[str, Any]) -> dict[str, Any] | None:
        key = query.get("key") or query.get("source")
        return self.docs.get(key) if key is not None else None

    async def update_one(self, query: dict[str, Any], update: dict[str, Any], upsert: bool = False):
        key = query.get("key") or query.get("source")
        assert key is not None
        existing = self.docs.get(key, {})
        if not existing and not upsert:
            return
        merged = dict(existing)
        merged.update(update.get("$set", {}))
        self.docs[key] = merged

    def find(self, query: dict[str, Any], _proj=None) -> _FakeCursor:
        poi_ids = set(query.get("poi_id", {}).get("$in", []))
        matched = [
            doc
            for doc in self.docs.values()
            if doc.get("poi_id") in poi_ids and doc.get("verified") is True
        ]
        return _FakeCursor(matched)


class _FakeDb:
    def __init__(self, verified_poi_ids: list[str] | None = None) -> None:
        self.pois_cache = _FakeCollection()
        self.source_health = _FakeCollection()
        verifications = {
            pid: {"poi_id": pid, "verified": True} for pid in (verified_poi_ids or [])
        }
        self.poi_verifications = _FakeCollection(verifications)

    def __getitem__(self, name: str) -> _FakeCollection:
        return getattr(self, name)


def _sample_overpass_elements() -> list[dict[str, Any]]:
    return [
        {
            "type": "node",
            "id": 101,
            "lat": 17.07,
            "lon": 79.28,
            "tags": {
                "name": "Suryapet Trauma Center",
                "amenity": "hospital",
                "emergency": "yes",
                "phone": "+91-8684-220108",
            },
        },
        {
            "type": "way",
            "id": 202,
            "center": {"lat": 17.065, "lon": 79.275},
            "tags": {
                "name": "City Clinic",
                "amenity": "clinic",
            },
        },
        {
            "type": "node",
            "id": 303,
            "lat": 17.061,
            "lon": 79.271,
            "tags": {
                "name": "NH65 IndianOil Fuel",
                "amenity": "fuel",
                "contact:phone": "+91-9876543210",
            },
        },
        {
            "type": "way",
            "id": 404,
            "center": {"lat": 17.08, "lon": 79.29},
            "tags": {
                "name": "Highway Rest Plaza",
                "highway": "rest_area",
            },
        },
        {
            "type": "node",
            "id": 505,
            "lat": 17.063,
            "lon": 79.273,
            "tags": {
                "name": "Suryapet Police Station",
                "amenity": "police",
            },
        },
        {
            "type": "node",
            "id": 606,
            "lat": 17.068,
            "lon": 79.278,
            "tags": {
                "name": "Orthopedic Speciality Hospital",
                "amenity": "hospital",
                "healthcare:speciality": "general;trauma",
            },
        },
    ]


def test_parse_overpass_elements_rules_and_sorting():
    pois = parse_overpass_elements(
        _sample_overpass_elements(),
        req_lat=17.06,
        req_lon=79.27,
        allowed_types={"hospital", "clinic", "fuel", "rest_area", "services", "police"},
        verified_ids={"osm-node-303"},
    )
    assert len(pois) == 6
    # Sorted closest first: fuel at (17.061, 79.271) is closest
    assert pois[0].id == "osm-node-303"
    assert pois[0].off_road is True
    assert pois[0].verified is True
    assert pois[0].phone == "+91-9876543210"

    by_id = {p.id: p for p in pois}
    assert by_id["osm-node-101"].trauma_capable is True
    assert by_id["osm-node-101"].off_road is False
    assert by_id["osm-node-606"].trauma_capable is True
    assert by_id["osm-way-202"].type == "clinic"
    assert by_id["osm-way-202"].off_road is False
    assert by_id["osm-way-404"].off_road is True
    assert by_id["osm-way-404"].verified is False
    assert by_id["osm-node-505"].type == "police"
    assert by_id["osm-node-505"].off_road is False


@pytest.mark.asyncio
async def test_overpass_cache_hit_and_stale_fallback():
    fake_db = _FakeDb(verified_poi_ids=["osm-node-303"])
    with respx.mock(assert_all_called=True) as mock:
        route = mock.post(OVERPASS_URL).respond(200, json={"elements": _sample_overpass_elements()})
        async with httpx.AsyncClient() as client:
            svc = OverpassService(db=fake_db, http_client=client)
            first = await svc.get_pois(17.06, 79.27, 15.0, ["hospital", "fuel", "police"])
            assert len(first) == 4  # 2 hospitals + 1 fuel + 1 police
            assert fake_db.source_health.docs["overpass"]["status"] == "ok"

            second = await svc.get_pois(17.06, 79.27, 15.0, ["hospital", "fuel", "police"])
            assert len(second) == 4
            assert route.call_count == 1

    # Expire cache and force Overpass failure -> should serve stale cache
    cache_key = build_pois_cache_key(17.06, 79.27, 15.0, ["hospital", "fuel", "police"])
    fake_db.pois_cache.docs[cache_key]["expires_at"] = datetime.now(timezone.utc) - timedelta(
        minutes=5
    )

    with respx.mock() as mock:
        mock.post(OVERPASS_URL).respond(502, text="busy")
        async with httpx.AsyncClient() as client:
            svc = OverpassService(db=fake_db, http_client=client)
            items, stale = await svc.get_pois_with_meta(
                17.06, 79.27, 15.0, ["hospital", "fuel", "police"]
            )
            assert stale is True
            assert len(items) == 4
            assert fake_db.source_health.docs["overpass"]["status"] == "degraded"


def test_pois_validation_and_emergency_numbers_endpoints(monkeypatch):
    monkeypatch.setenv("MONGODB_URI", "mongodb+srv://u:p@c.example.net/")
    from app.config import get_settings

    get_settings.cache_clear()
    fake_db = _FakeDb()

    with respx.mock() as mock:
        mock.post(OVERPASS_URL).respond(200, json={"elements": _sample_overpass_elements()})
        with monkeypatch.context() as mp:
            mp.setattr("app.services.overpass.get_database", lambda: fake_db)
            app = create_app()
            client = TestClient(app)

            res = client.get("/api/pois?lat=17.06&lon=79.27&radius_km=15&types=hospital,fuel,police")
            assert res.status_code == 200
            data = res.json()
            assert len(data) == 4

            # Radius > 25 km rejected cleanly
            bad = client.get("/api/pois?lat=17.06&lon=79.27&radius_km=30")
            assert bad.status_code == 422
            assert bad.json()["error"]["code"] == "VALIDATION_ERROR"

            in_num = client.get("/api/emergency-numbers?country_code=IN").json()
            assert in_num == {
                "general": "112",
                "police": "100",
                "ambulance": "108",
                "fire": "101",
                "highway_helpline": "1033",
            }
            assert client.get("/api/emergency-numbers?country_code=FR").json()["general"] == "112"
            assert client.get("/api/emergency-numbers?country_code=AU").json()["general"] == "000"
            assert client.get("/api/emergency-numbers?country_code=US").json()["general"] == "911"
            assert client.get("/api/emergency-numbers?country_code=GB").json()["general"] == "999"
            assert client.get("/api/emergency-numbers?country_code=ZZ").json()["general"] == "112"
