"""Lazy singleton AsyncMongoClient connection, error hints, and idempotent Atlas indexes."""

from __future__ import annotations

import logging
import time
from typing import Any

import certifi
from pymongo import ASCENDING, DESCENDING, GEOSPHERE, AsyncMongoClient
from pymongo.errors import ConfigurationError, OperationFailure, ServerSelectionTimeoutError

from app.config import get_settings

logger = logging.getLogger("fogguard.db")

_client: AsyncMongoClient[dict[str, Any]] | None = None
_db_backoff_until: float = 0.0
_DB_BACKOFF_SECONDS = 20.0


def is_db_available() -> bool:
    """Return False briefly after a connection failure to prevent cascading 5s timeouts."""
    return time.monotonic() >= _db_backoff_until


def mark_db_unavailable(seconds: float = _DB_BACKOFF_SECONDS) -> None:
    global _db_backoff_until
    _db_backoff_until = time.monotonic() + seconds


def mark_db_available() -> None:
    global _db_backoff_until
    _db_backoff_until = 0.0


def classify_mongo_error(exc: Exception) -> str:
    """Return an actionable diagnostic hint without ever leaking credentials or URIs."""
    if isinstance(exc, ServerSelectionTimeoutError):
        return "Check Atlas Network Access: is this IP allowed?"
    if isinstance(exc, OperationFailure) and getattr(exc, "code", None) == 18:
        return "Check username/password in MONGODB_URI; special characters must be URL-encoded."
    if isinstance(exc, ConfigurationError):
        return "Check the cluster host and that pymongo[srv] is installed."
    return f"MongoDB connection error ({type(exc).__name__})."


def get_mongo_client() -> AsyncMongoClient[dict[str, Any]]:
    """Create (lazily) and reuse one module-level PyMongo AsyncMongoClient."""
    global _client
    if _client is None:
        settings = get_settings()
        _client = AsyncMongoClient(
            settings.MONGODB_URI.get_secret_value(),
            serverSelectionTimeoutMS=5000,
            appname="fogguard-api",
            tlsCAFile=certifi.where(),
        )
    return _client


def get_database():
    """Return the configured target MongoDB database handle."""
    settings = get_settings()
    return get_mongo_client()[settings.MONGODB_DB]


async def close_mongo_client() -> None:
    """Close the shared MongoDB client cleanly during app shutdown."""
    global _client
    if _client is not None:
        await _client.close()
        _client = None


async def ensure_indexes(db: Any) -> None:
    """Create all FogGuard indexes idempotently without disturbing existing collections."""
    await db["reports"].create_index([("location", GEOSPHERE)], name="idx_reports_location_2dsphere")
    await db["reports"].create_index(
        [("expires_at", ASCENDING)], expireAfterSeconds=0, name="idx_reports_expires_ttl"
    )
    await db["reports"].create_index(
        [("status", ASCENDING), ("created_at", DESCENDING)],
        name="idx_reports_status_created",
    )

    await db["report_confirmations"].create_index(
        [("report_id", ASCENDING), ("device_id", ASCENDING)],
        unique=True,
        name="uniq_confirm_report_device",
    )

    await db["obs_cache"].create_index([("key", ASCENDING)], unique=True, name="uniq_obs_cache_key")
    await db["obs_cache"].create_index(
        [("expires_at", ASCENDING)], expireAfterSeconds=0, name="idx_obs_cache_ttl"
    )

    await db["telemetry"].create_index(
        [("location", GEOSPHERE)], name="idx_telemetry_location_2dsphere"
    )
    await db["telemetry"].create_index(
        [("created_at", ASCENDING)], expireAfterSeconds=900, name="idx_telemetry_created_ttl"
    )

    await db["shares"].create_index(
        [("created_at", ASCENDING)], expireAfterSeconds=86400, name="idx_shares_created_ttl"
    )

    await db["routes"].create_index(
        [("created_at", ASCENDING)], expireAfterSeconds=86400, name="idx_routes_created_ttl"
    )

    await db["pois_cache"].create_index(
        [("key", ASCENDING)], unique=True, name="uniq_pois_cache_key"
    )
    await db["pois_cache"].create_index(
        [("expires_at", ASCENDING)], expireAfterSeconds=0, name="idx_pois_cache_ttl"
    )

    await db["source_health"].create_index(
        [("source", ASCENDING)], unique=True, name="uniq_source_health_source"
    )


async def ping_database() -> bool:
    """Ping MongoDB Atlas and return True when reachable."""
    try:
        db = get_database()
        await db.command("ping")
        mark_db_available()
        return True
    except Exception as exc:
        mark_db_unavailable()
        logger.warning("MongoDB ping failed: %s", classify_mongo_error(exc))
        return False


async def init_database() -> bool:
    """Ping MongoDB and ensure all required Atlas indexes on startup."""
    try:
        db = get_database()
        await db.command("ping")
        await ensure_indexes(db)
        mark_db_available()
        logger.info("MongoDB connected and indexes verified for db=%s", get_settings().MONGODB_DB)
        return True
    except Exception as exc:
        mark_db_unavailable()
        logger.error("MongoDB initialization failed: %s", classify_mongo_error(exc))
        return False
