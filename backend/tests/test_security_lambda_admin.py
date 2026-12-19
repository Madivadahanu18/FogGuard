from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from mangum import Mangum

import app.db as db_module
from app.config import Settings, get_settings
from app.lambda_handler import handler
from app.main import create_app
from tests.test_reports_telemetry_share import FakeDatabase


def test_lambda_handler_lazy_mongo_initialization() -> None:
    assert isinstance(handler, Mangum)
    # Importing lambda_handler/app must never open an Atlas client eagerly
    assert db_module._client is None


def test_input_validation_bounds_across_endpoints(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_db = FakeDatabase()
    monkeypatch.setattr("app.routers.reports.get_database", lambda: fake_db)
    monkeypatch.setattr("app.routers.pois.OverpassService.get_pois", lambda *_a, **_kw: [])
    client = TestClient(create_app())

    # Lat/lon out of bounds
    bad_lat = client.post(
        "/api/reports",
        json={"device_id": "d1", "type": "fog", "lat": 95.0, "lon": 80.0},
    )
    assert bad_lat.status_code == 422

    bad_lon = client.get("/api/weather?lat=17.0&lon=181.0")
    assert bad_lon.status_code == 422

    # Radius cap > 25 km
    bad_radius = client.get("/api/pois?lat=17.0&lon=79.0&radius_km=50")
    assert bad_radius.status_code == 422

    # Text length caps & blank device_id
    too_long_note = client.post(
        "/api/reports",
        json={"device_id": "d1", "type": "fog", "lat": 17.0, "lon": 79.0, "note": "x" * 281},
    )
    assert too_long_note.status_code == 422

    blank_dev = client.post(
        "/api/reports",
        json={"device_id": "   ", "type": "fog", "lat": 17.0, "lon": 79.0},
    )
    assert blank_dev.status_code == 422

    long_q = client.get(f"/api/geocode?q={'a' * 121}")
    assert long_q.status_code == 422


def test_unhandled_exception_hides_stack_trace_and_no_secret_in_logs(
    caplog: pytest.LogCaptureFixture,
) -> None:
    app = create_app()

    @app.get("/api/_boom")
    async def _boom() -> dict[str, str]:
        raise RuntimeError("sensitive internal detail")

    client = TestClient(app, raise_server_exceptions=False)
    with caplog.at_level(logging.INFO):
        res = client.get("/api/_boom", headers={"Origin": "http://localhost:5173"})

    assert res.status_code == 500
    assert res.headers.get("access-control-allow-origin") == "http://localhost:5173"
    body = res.json()
    assert body == {
        "error": {
            "code": "INTERNAL_ERROR",
            "message": "An unexpected server error occurred.",
        }
    }
    assert "Traceback" not in res.text
    assert "sensitive internal detail" not in res.text
    secret_uri = get_settings().MONGODB_URI.get_secret_value()
    assert secret_uri not in caplog.text


def test_admin_endpoints_and_optional_key_guard(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_db = FakeDatabase()
    now = datetime.now(timezone.utc)
    fake_db["reports"].docs.append(
        {
            "id": "adm-rep-1",
            "device_id": "dev-1",
            "type": "fog",
            "lat": 17.06,
            "lon": 79.27,
            "confirmations": 1,
            "status": "unconfirmed",
            "verified": False,
            "dismissed": False,
            "created_at": now,
            "expires_at": now + timedelta(minutes=25),
        }
    )
    fake_db["source_health"].docs.append(
        {"source": "open-meteo", "status": "ok", "last_success_at": now.isoformat()}
    )
    fake_db["source_health"].docs.append(
        {"source": "overpass", "status": "degraded", "last_success_at": now.isoformat()}
    )

    monkeypatch.setattr("app.routers.admin.get_database", lambda: fake_db)
    monkeypatch.setattr(
        "app.routers.admin.get_settings",
        lambda: Settings(MONGODB_URI="mongodb+srv://u:p@cluster.example.net/db", ADMIN_KEY="topsecret-key"),
    )

    client = TestClient(create_app())

    stats_res = client.get("/api/admin/stats")
    assert stats_res.status_code == 200
    assert stats_res.json()["reports_24h"] == 1
    assert stats_res.json()["active_fog_segments"] == 1

    health_res = client.get("/api/admin/sources-health")
    assert health_res.status_code == 200
    by_name = {item["name"]: item["status"] for item in health_res.json()}
    assert by_name["open-meteo"] == "healthy"
    assert by_name["overpass"] == "degraded"

    # Rejects missing or wrong X-Admin-Key
    unauth = client.post("/api/admin/reports/adm-rep-1/verify")
    assert unauth.status_code == 401

    # Accepts valid X-Admin-Key
    ok_verify = client.post(
        "/api/admin/reports/adm-rep-1/verify",
        headers={"X-Admin-Key": "topsecret-key"},
    )
    assert ok_verify.status_code == 200
    assert ok_verify.json()["verified"] is True
    assert ok_verify.json()["confirmed"] is True

    ok_dismiss = client.post(
        "/api/admin/reports/adm-rep-1/dismiss",
        headers={"X-Admin-Key": "topsecret-key"},
    )
    assert ok_dismiss.status_code == 200
    assert ok_dismiss.json()["dismissed"] is True
