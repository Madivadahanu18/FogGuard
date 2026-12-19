"""Tests for configuration validation, MongoDB error hints, indexes, and /api/health."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient
from pymongo import ASCENDING, DESCENDING, GEOSPHERE
from pymongo.errors import ConfigurationError, OperationFailure, ServerSelectionTimeoutError

from app.config import Settings
from app.core.errors import ApiError
from app.db import classify_mongo_error, ensure_indexes
from app.main import create_app


class _FakeCollection:
    def __init__(self) -> None:
        self.indexes: list[tuple[list[tuple[str, object]], dict[str, object]]] = []

    async def create_index(self, keys, **kwargs):
        self.indexes.append((list(keys), kwargs))
        return kwargs.get("name", "idx")


class _FakeDb:
    def __init__(self) -> None:
        self.collections: dict[str, _FakeCollection] = {}

    def __getitem__(self, name: str) -> _FakeCollection:
        if name not in self.collections:
            self.collections[name] = _FakeCollection()
        return self.collections[name]


def test_settings_rejects_empty_mongodb_uri(monkeypatch):
    monkeypatch.setenv("MONGODB_URI", "   ")
    with pytest.raises(Exception):
        Settings(_env_file=None)


def test_classify_mongo_error_hints():
    assert "Network Access" in classify_mongo_error(ServerSelectionTimeoutError("timeout"))
    assert "URL-encoded" in classify_mongo_error(OperationFailure("auth failed", code=18))
    assert "pymongo[srv]" in classify_mongo_error(ConfigurationError("bad srv"))


@pytest.mark.asyncio
async def test_ensure_indexes_creates_all_collections_and_ttls():
    fake_db = _FakeDb()
    await ensure_indexes(fake_db)

    assert set(fake_db.collections.keys()) == {
        "reports",
        "report_confirmations",
        "obs_cache",
        "telemetry",
        "shares",
        "routes",
        "pois_cache",
        "source_health",
    }

    assert ([("location", GEOSPHERE)], {"name": "idx_reports_location_2dsphere"}) in fake_db[
        "reports"
    ].indexes
    assert (
        [("expires_at", ASCENDING)],
        {"expireAfterSeconds": 0, "name": "idx_reports_expires_ttl"},
    ) in fake_db["reports"].indexes
    assert (
        [("status", ASCENDING), ("created_at", DESCENDING)],
        {"name": "idx_reports_status_created"},
    ) in fake_db["reports"].indexes

    assert (
        [("report_id", ASCENDING), ("device_id", ASCENDING)],
        {"unique": True, "name": "uniq_confirm_report_device"},
    ) in fake_db["report_confirmations"].indexes

    assert (
        [("key", ASCENDING)],
        {"unique": True, "name": "uniq_obs_cache_key"},
    ) in fake_db["obs_cache"].indexes
    assert (
        [("expires_at", ASCENDING)],
        {"expireAfterSeconds": 0, "name": "idx_obs_cache_ttl"},
    ) in fake_db["obs_cache"].indexes

    assert ([("location", GEOSPHERE)], {"name": "idx_telemetry_location_2dsphere"}) in fake_db[
        "telemetry"
    ].indexes
    assert (
        [("created_at", ASCENDING)],
        {"expireAfterSeconds": 900, "name": "idx_telemetry_created_ttl"},
    ) in fake_db["telemetry"].indexes

    assert (
        [("created_at", ASCENDING)],
        {"expireAfterSeconds": 86400, "name": "idx_shares_created_ttl"},
    ) in fake_db["shares"].indexes

    assert (
        [("created_at", ASCENDING)],
        {"expireAfterSeconds": 86400, "name": "idx_routes_created_ttl"},
    ) in fake_db["routes"].indexes

    assert (
        [("key", ASCENDING)],
        {"unique": True, "name": "uniq_pois_cache_key"},
    ) in fake_db["pois_cache"].indexes
    assert (
        [("expires_at", ASCENDING)],
        {"expireAfterSeconds": 0, "name": "idx_pois_cache_ttl"},
    ) in fake_db["pois_cache"].indexes

    assert (
        [("source", ASCENDING)],
        {"unique": True, "name": "uniq_source_health_source"},
    ) in fake_db["source_health"].indexes


def test_health_endpoint_ok_and_down_and_global_error_shape(monkeypatch):
    monkeypatch.setenv("MONGODB_URI", "mongodb+srv://user:pass@cluster.example.net/?retryWrites=true")
    monkeypatch.setenv("MONGODB_DB", "fogguard")

    from app.config import get_settings

    get_settings.cache_clear()
    app = create_app()

    @app.get("/api/_test-error")
    async def _boom():
        raise ApiError(418, "TEAPOT", "Simulated domain error")

    with (
        patch("app.main.init_database", new=AsyncMock(return_value=True)),
        patch("app.main.close_mongo_client", new=AsyncMock()),
    ):
        with TestClient(app) as client:
            with patch("app.routers.health.ping_database", new=AsyncMock(return_value=True)):
                res = client.get("/api/health")
                assert res.status_code == 200
                body = res.json()
                assert body["status"] == "ok"
                assert body["db"] == "ok"
                assert body["db_name"] == "fogguard"
                assert "cluster.example.net" not in res.text
                assert "mongodb+srv" not in res.text

            with patch("app.routers.health.ping_database", new=AsyncMock(return_value=False)):
                res_down = client.get("/api/health")
                assert res_down.status_code == 200
                assert res_down.json()["status"] == "degraded"
                assert res_down.json()["db"] == "down"

            err_res = client.get("/api/_test-error")
            assert err_res.status_code == 418
            assert err_res.json() == {"error": {"code": "TEAPOT", "message": "Simulated domain error"}}
