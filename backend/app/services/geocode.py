"""Nominatim geocoding service enforcing 1 req/s rate limiting, User-Agent, timeout, and caching."""

from __future__ import annotations

import asyncio
import logging
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

import httpx
from pymongo.errors import PyMongoError

from app.config import get_settings
from app.core.errors import ApiError
from app.db import get_database, is_db_available, mark_db_unavailable
from app.models.schemas import GeocodeResult

logger = logging.getLogger("fogguard.geocode")

NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search"
HTTP_TIMEOUT_SECONDS = 8.0
MIN_REQUEST_INTERVAL_SECONDS = 1.0
CACHE_TTL_HOURS = 24


class _NominatimRateLimiter:
    """Coroutine-safe 1 req/s limiter complying with Nominatim Usage Policy."""

    def __init__(
        self,
        min_interval_seconds: float = MIN_REQUEST_INTERVAL_SECONDS,
        clock: Callable[[], float] | None = None,
    ) -> None:
        self._min_interval = min_interval_seconds
        self._clock = clock or time.monotonic
        self._last_request_monotonic: float = 0.0
        self._lock: asyncio.Lock | None = None

    def _get_lock(self) -> asyncio.Lock:
        if self._lock is None:
            self._lock = asyncio.Lock()
        return self._lock

    async def acquire(self) -> None:
        async with self._get_lock():
            now = self._clock()
            elapsed = now - self._last_request_monotonic
            if self._last_request_monotonic > 0.0 and elapsed < self._min_interval:
                await asyncio.sleep(self._min_interval - elapsed)
            self._last_request_monotonic = self._clock()


_rate_limiter = _NominatimRateLimiter()


def build_geocode_cache_key(query: str) -> str:
    """Normalize query text into a deterministic obs_cache key."""
    normalized = " ".join(query.strip().lower().split())
    return f"nom:{normalized}"


def _is_fresh(doc: dict[str, Any], now: datetime) -> bool:
    expires_at = doc.get("expires_at")
    if not isinstance(expires_at, datetime):
        return False
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    return expires_at > now


def _parse_nominatim_items(items: list[dict[str, Any]]) -> list[GeocodeResult]:
    results: list[GeocodeResult] = []
    for item in items:
        if "lat" not in item or "lon" not in item:
            continue
        address = item.get("address") or {}
        raw_cc = str(address.get("country_code") or "IN").strip().upper()
        country_code = raw_cc[:8] if raw_cc else "IN"
        name = str(item.get("display_name") or item.get("name") or "").strip()[:240]
        if not name:
            continue
        results.append(
            GeocodeResult(
                name=name,
                lat=float(item["lat"]),
                lon=float(item["lon"]),
                country_code=country_code,
            )
        )
    return results


async def _update_nominatim_health(
    db: Any, status: str, now_iso: str, detail: str | None = None
) -> None:
    if db is None:
        return
    payload: dict[str, Any] = {
        "$set": {
            "source": "nominatim",
            "status": status,
            "updated_at": now_iso,
            "detail": detail,
        }
    }
    if status == "ok":
        payload["$set"]["last_success_at"] = now_iso
    try:
        await db["source_health"].update_one({"source": "nominatim"}, payload, upsert=True)
    except PyMongoError as exc:
        logger.warning("Unable to update source_health for nominatim: %s", type(exc).__name__)


async def _request_nominatim(
    client: httpx.AsyncClient,
    params: dict[str, Any],
    limiter: _NominatimRateLimiter,
) -> list[dict[str, Any]]:
    """Query Nominatim respecting 1 req/s rate limit, User-Agent header, 8s timeout, 1 retry."""
    headers = {
        "User-Agent": get_settings().NOMINATIM_USER_AGENT,
        "Accept": "application/json",
    }
    last_exc: Exception | None = None
    for attempt in range(2):
        try:
            await limiter.acquire()
            response = await client.get(
                NOMINATIM_SEARCH_URL,
                params=params,
                headers=headers,
                timeout=HTTP_TIMEOUT_SECONDS,
            )
            response.raise_for_status()
            data = response.json()
            return data if isinstance(data, list) else []
        except (httpx.TimeoutException, httpx.TransportError, httpx.HTTPStatusError) as exc:
            last_exc = exc
            if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code < 500:
                break
            if attempt == 0:
                logger.warning("Nominatim lookup failed (%s); retrying once", type(exc).__name__)
    assert last_exc is not None
    raise last_exc


class GeocodeService:
    """Async Nominatim search service with 1 req/s throttling and MongoDB caching."""

    def __init__(
        self,
        db: Any | None = None,
        http_client: httpx.AsyncClient | None = None,
        rate_limiter: _NominatimRateLimiter | None = None,
    ) -> None:
        self._db = db
        self._http_client = http_client
        self._rate_limiter = rate_limiter or _rate_limiter

    def _resolve_db(self) -> Any:
        if self._db is not None:
            return self._db
        return get_database() if is_db_available() else None

    async def search(self, query: str, limit: int = 5) -> list[GeocodeResult]:
        cleaned = " ".join(query.strip().split())
        if len(cleaned) < 2:
            raise ApiError(422, "INVALID_QUERY", "Query must be at least 2 characters.")

        db = self._resolve_db()
        now = datetime.now(timezone.utc)
        now_iso = now.isoformat()
        key = build_geocode_cache_key(cleaned)

        cached = None
        if db is not None:
            try:
                cached = await db["obs_cache"].find_one({"key": key})
            except PyMongoError as exc:
                if self._db is None:
                    mark_db_unavailable()
                    db = None
                logger.warning("Unable to read geocode cache: %s", type(exc).__name__)

        if cached and _is_fresh(cached, now):
            logger.info("geocode cache hit key=%s", key)
            return [GeocodeResult(**item) for item in cached.get("data", [])]

        params = {
            "q": cleaned,
            "format": "jsonv2",
            "addressdetails": 1,
            "limit": max(1, min(limit, 8)),
        }

        try:
            if self._http_client is not None:
                raw_items = await _request_nominatim(self._http_client, params, self._rate_limiter)
            else:
                async with httpx.AsyncClient() as client:
                    raw_items = await _request_nominatim(client, params, self._rate_limiter)

            results = _parse_nominatim_items(raw_items)
            if db is not None and results:
                try:
                    await db["obs_cache"].update_one(
                        {"key": key},
                        {
                            "$set": {
                                "key": key,
                                "source": "nominatim",
                                "data": [r.model_dump() for r in results],
                                "fetched_at": now,
                                "expires_at": now + timedelta(hours=CACHE_TTL_HOURS),
                            }
                        },
                        upsert=True,
                    )
                except PyMongoError as exc:
                    if self._db is None:
                        mark_db_unavailable()
                        db = None
                    logger.warning("Unable to write geocode cache: %s", type(exc).__name__)
            await _update_nominatim_health(db, "ok", now_iso, "Nominatim geocoding active")
            return results
        except Exception as exc:
            logger.warning("Nominatim geocode failed (%s)", type(exc).__name__)
            if cached:
                await _update_nominatim_health(
                    db, "degraded", now_iso, f"Serving stale geocode cache ({type(exc).__name__})"
                )
                return [GeocodeResult(**item) for item in cached.get("data", [])]
            await _update_nominatim_health(
                db, "down", now_iso, f"Nominatim unavailable ({type(exc).__name__})"
            )
            raise ApiError(
                502,
                "NOMINATIM_UNAVAILABLE",
                "Geocoding service is unavailable and no cached result exists.",
            ) from exc
