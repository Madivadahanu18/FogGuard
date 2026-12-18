from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from pymongo.errors import DuplicateKeyError

from app.core.geo import snap_point_to_polyline
from app.main import create_app
from app.services.stopped_traffic import detect_stopped_traffic


def _matches(doc: dict[str, Any], query: dict[str, Any]) -> bool:
    for key, condition in query.items():
        val = doc.get(key)
        if isinstance(condition, dict):
            for op, expected in condition.items():
                if op == "$ne" and val == expected:
                    return False
                elif op == "$gt":
                    if val is None or not (val > expected):
                        return False
                elif op == "$gte":
                    if val is None or not (val >= expected):
                        return False
                elif op == "$geoWithin":
                    box = expected.get("$box")
                    coords = (val or {}).get("coordinates") if isinstance(val, dict) else None
                    if not box or not coords or len(coords) < 2:
                        return False
                    (min_lon, min_lat), (max_lon, max_lat) = box
                    lon, lat = coords[0], coords[1]
                    if not (min_lon <= lon <= max_lon and min_lat <= lat <= max_lat):
                        return False
        else:
            if val != condition:
                return False
    return True


class _FakeCursor:
    def __init__(self, docs: list[dict[str, Any]]) -> None:
        self._docs = docs

    async def to_list(self, length: int = 100) -> list[dict[str, Any]]:
        return [dict(doc) for doc in self._docs[:length]]


class FakeCollection:
    def __init__(self, unique_pair: tuple[str, str] | None = None) -> None:
        self.docs: list[dict[str, Any]] = []
        self._unique_pair = unique_pair
        self._seen_pairs: set[tuple[Any, Any]] = set()

    async def count_documents(self, query: dict[str, Any]) -> int:
        return sum(1 for doc in self.docs if _matches(doc, query))

    async def insert_one(self, doc: dict[str, Any]) -> SimpleNamespace:
        if self._unique_pair is not None:
            k1, k2 = self._unique_pair
            pair = (doc.get(k1), doc.get(k2))
            if pair in self._seen_pairs:
                raise DuplicateKeyError(f"Duplicate key on {self._unique_pair}")
            self._seen_pairs.add(pair)
        stored = dict(doc)
        self.docs.append(stored)
        return SimpleNamespace(inserted_id=stored.get("id", len(self.docs)))

    async def find_one(self, query: dict[str, Any]) -> dict[str, Any] | None:
        for doc in self.docs:
            if _matches(doc, query):
                return dict(doc)
        return None

    async def update_one(
        self, query: dict[str, Any], update: dict[str, Any], upsert: bool = False
    ) -> SimpleNamespace:
        matched = 0
        for doc in self.docs:
            if _matches(doc, query):
                matched += 1
                for k, v in (update.get("$set") or {}).items():
                    doc[k] = v
                break
        if matched == 0 and upsert:
            new_doc = {k: v for k, v in query.items() if not isinstance(v, dict)}
            new_doc.update(update.get("$set") or {})
            self.docs.append(new_doc)
        return SimpleNamespace(matched_count=matched)

    def find(self, query: dict[str, Any]) -> _FakeCursor:
        return _FakeCursor([doc for doc in self.docs if _matches(doc, query)])


class FakeDatabase:
    def __init__(self) -> None:
        self.collections: dict[str, FakeCollection] = {
            "reports": FakeCollection(),
            "report_confirmations": FakeCollection(unique_pair=("report_id", "device_id")),
            "telemetry": FakeCollection(),
            "shares": FakeCollection(),
            "routes": FakeCollection(),
        }

    def __getitem__(self, name: str) -> FakeCollection:
        if name not in self.collections:
            self.collections[name] = FakeCollection()
        return self.collections[name]


@pytest.fixture()
def client_and_db(monkeypatch: pytest.MonkeyPatch) -> tuple[TestClient, FakeDatabase]:
    fake_db = FakeDatabase()
    for module_path in (
        "app.routers.reports.get_database",
        "app.routers.telemetry.get_database",
        "app.routers.route.get_database",
        "app.routers.share.get_database",
    ):
        monkeypatch.setattr(module_path, lambda db=fake_db: db)
    app = create_app()
    return TestClient(app), fake_db


def test_create_report_and_rate_limit(client_and_db: tuple[TestClient, FakeDatabase]) -> None:
    client, fake_db = client_and_db
    payload = {
        "device_id": "device-alpha",
        "type": "fog",
        "lat": 16.5062,
        "lon": 80.6480,
        "visibility_class": "dense",
        "note": "Heavy fog near junction",
    }

    for i in range(5):
        res = client.post("/api/reports", json={**payload, "note": f"Report {i}"})
        assert res.status_code == 201
        body = res.json()
        assert body["status"] == "unconfirmed"
        assert body["confirmed"] is False
        assert body["confirmations"] == 0
        assert body["expires_at"] is not None

    stored_doc = fake_db["reports"].docs[0]
    assert stored_doc["location"] == {"type": "Point", "coordinates": [80.6480, 16.5062]}
    ttl = stored_doc["expires_at"] - stored_doc["created_at"]
    assert timedelta(minutes=29) <= ttl <= timedelta(minutes=31)

    sixth = client.post("/api/reports", json=payload)
    assert sixth.status_code == 429
    assert sixth.json()["error"]["code"] == "RATE_LIMITED"


def test_list_reports_bounding_box_excludes_dismissed_and_expired(
    client_and_db: tuple[TestClient, FakeDatabase],
) -> None:
    client, fake_db = client_and_db
    now = datetime.now(timezone.utc)

    # Inside box, active
    res = client.post(
        "/api/reports",
        json={"device_id": "dev-1", "type": "accident", "lat": 17.05, "lon": 79.27},
    )
    assert res.status_code == 201
    active_id = res.json()["id"]

    # Outside box
    res_out = client.post(
        "/api/reports",
        json={"device_id": "dev-2", "type": "fog", "lat": 18.50, "lon": 78.00},
    )
    assert res_out.status_code == 201

    # Inside box, dismissed
    fake_db["reports"].docs.append(
        {
            "id": "dismissed-1",
            "device_id": "dev-3",
            "type": "obstacle",
            "lat": 17.06,
            "lon": 79.28,
            "location": {"type": "Point", "coordinates": [79.28, 17.06]},
            "confirmations": 0,
            "status": "dismissed",
            "dismissed": True,
            "verified": False,
            "created_at": now,
            "expires_at": now + timedelta(minutes=20),
        }
    )

    # Inside box, expired
    fake_db["reports"].docs.append(
        {
            "id": "expired-1",
            "device_id": "dev-4",
            "type": "fog",
            "lat": 17.06,
            "lon": 79.28,
            "location": {"type": "Point", "coordinates": [79.28, 17.06]},
            "confirmations": 0,
            "status": "unconfirmed",
            "dismissed": False,
            "verified": False,
            "created_at": now - timedelta(minutes=45),
            "expires_at": now - timedelta(minutes=15),
        }
    )

    listed = client.get("/api/reports?min_lat=17.0&min_lon=79.0&max_lat=17.2&max_lon=79.5")
    assert listed.status_code == 200
    ids = [r["id"] for r in listed.json()]
    assert ids == [active_id]


def test_confirm_report_rules_and_expiry_extension(
    client_and_db: tuple[TestClient, FakeDatabase],
) -> None:
    client, _ = client_and_db
    created = client.post(
        "/api/reports",
        json={"device_id": "creator-dev", "type": "stopped_vehicle", "lat": 17.06, "lon": 79.27},
    )
    assert created.status_code == 201
    report = created.json()
    report_id = report["id"]
    initial_expiry = datetime.fromisoformat(report["expires_at"])

    # Creator self-confirm rejected
    self_res = client.post(
        f"/api/reports/{report_id}/confirm",
        json={"device_id": "creator-dev", "lat": 17.06, "lon": 79.27},
    )
    assert self_res.status_code == 403
    assert self_res.json()["error"]["code"] == "SELF_CONFIRMATION_FORBIDDEN"

    # Too far away (> 1 km) rejected
    far_res = client.post(
        f"/api/reports/{report_id}/confirm",
        json={"device_id": "far-dev", "lat": 17.09, "lon": 79.30},
    )
    assert far_res.status_code == 403
    assert far_res.json()["error"]["code"] == "TOO_FAR_TO_CONFIRM"

    # First nearby distinct confirmation -> confirmations=1, still unconfirmed
    first_res = client.post(
        f"/api/reports/{report_id}/confirm",
        json={"device_id": "nearby-1", "lat": 17.062, "lon": 79.271},
    )
    assert first_res.status_code == 200
    assert first_res.json()["confirmations"] == 1
    assert first_res.json()["status"] == "unconfirmed"
    assert first_res.json()["confirmed"] is False

    # Repeat confirmation from same device rejected (unique constraint)
    dup_res = client.post(
        f"/api/reports/{report_id}/confirm",
        json={"device_id": "nearby-1", "lat": 17.062, "lon": 79.271},
    )
    assert dup_res.status_code == 409
    assert dup_res.json()["error"]["code"] == "DUPLICATE_CONFIRMATION"

    # Second distinct nearby confirmation -> confirmed=True & +30 min expiry extension
    second_res = client.post(
        f"/api/reports/{report_id}/confirm",
        json={"device_id": "nearby-2"},  # also verifies optional lat/lon fallback
    )
    assert second_res.status_code == 200
    body2 = second_res.json()
    assert body2["confirmations"] == 2
    assert body2["status"] == "confirmed"
    assert body2["confirmed"] is True
    extended_expiry = datetime.fromisoformat(body2["expires_at"])
    assert extended_expiry - initial_expiry >= timedelta(minutes=29)


def test_telemetry_ingestion_and_stopped_traffic_detection(
    client_and_db: tuple[TestClient, FakeDatabase],
) -> None:
    client, fake_db = client_and_db

    # Telemetry endpoint stores anonymous location without PII
    t_res = client.post(
        "/api/telemetry",
        json={
            "device_id": "veh-1",
            "lat": 17.00,
            "lon": 79.20,
            "speed_kmh": 72.5,
            "heading": 280,
        },
    )
    assert t_res.status_code == 204
    assert len(fake_db["telemetry"].docs) == 1
    ping_doc = fake_db["telemetry"].docs[0]
    assert ping_doc["location"] == {"type": "Point", "coordinates": [79.20, 17.00]}
    assert "name" not in ping_doc and "phone" not in ping_doc

    # Route polyline ~20 km east-west near lat 17.00
    geometry = [[17.00, 79.00], [17.00, 79.20]]
    along, lateral = snap_point_to_polyline(17.00, 79.10, geometry)
    assert 9.5 <= along <= 11.5
    assert lateral < 0.01

    now = datetime.now(timezone.utc)
    # Pure unit test: 2 stopped devices within 300 m after >40 km/h -> medium confidence
    two_pings = [
        {"device_id": "d1", "lat": 17.0000, "lon": 79.1000, "speed_kmh": 65.0, "created_at": now - timedelta(minutes=4)},
        {"device_id": "d1", "lat": 17.0000, "lon": 79.1000, "speed_kmh": 4.0, "created_at": now - timedelta(minutes=1)},
        {"device_id": "d2", "lat": 17.0001, "lon": 79.1010, "speed_kmh": 3.0, "created_at": now - timedelta(seconds=30)},
        # Off-route > 100 m should be ignored
        {"device_id": "off", "lat": 17.0030, "lon": 79.1000, "speed_kmh": 0.0, "created_at": now - timedelta(seconds=20)},
    ]
    medium_hits = detect_stopped_traffic("r-1", geometry, two_pings, now=now)
    assert len(medium_hits) == 1
    assert medium_hits[0].confidence == "medium"
    assert 9.5 <= (medium_hits[0].distance_along_km or 0) <= 11.5

    # Without prior >40 km/h speed, no incident should be raised
    slow_only = [
        {"device_id": "d1", "lat": 17.0000, "lon": 79.1000, "speed_kmh": 5.0, "created_at": now - timedelta(minutes=1)},
        {"device_id": "d2", "lat": 17.0001, "lon": 79.1010, "speed_kmh": 4.0, "created_at": now - timedelta(seconds=30)},
    ]
    assert detect_stopped_traffic("r-1", geometry, slow_only, now=now) == []

    # 3 distinct stopped devices via route endpoint -> high confidence
    fake_db["routes"].docs.append({"route_id": "route-nh65", "geometry": geometry})
    fake_db["telemetry"].docs = two_pings + [
        {"device_id": "d3", "lat": 17.0000, "lon": 79.1015, "speed_kmh": 2.0, "created_at": now - timedelta(seconds=10)},
    ]
    route_res = client.get("/api/route/route-nh65/stopped-traffic")
    assert route_res.status_code == 200
    items = route_res.json()
    assert len(items) == 1
    assert items[0]["confidence"] == "high"
    assert items[0]["route_id"] == "route-nh65"


def test_share_lifecycle(client_and_db: tuple[TestClient, FakeDatabase]) -> None:
    client, _ = client_and_db

    created = client.post(
        "/api/share",
        json={"device_id": "sos-dev", "lat": 16.51, "lon": 80.65},
    )
    assert created.status_code == 201
    share = created.json()
    share_id = share["share_id"]
    assert len(share_id) >= 22
    assert share["url"] == f"/share/{share_id}"

    put_res = client.put(f"/api/share/{share_id}", json={"lat": 16.55, "lon": 80.60})
    assert put_res.status_code == 204

    get_res = client.get(f"/api/share/{share_id}")
    assert get_res.status_code == 200
    loc = get_res.json()
    assert loc["lat"] == pytest.approx(16.55)
    assert loc["lon"] == pytest.approx(80.60)
    assert "updated_at" in loc

    missing = client.get("/api/share/nonexistent-id-1234567890")
    assert missing.status_code == 404
