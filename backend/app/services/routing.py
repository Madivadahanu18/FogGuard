"""OSRM routing client service with MongoDB route caching, timeouts, and health metrics."""

from __future__ import annotations

import hashlib
import logging
from collections import OrderedDict
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from pymongo.errors import PyMongoError

from app.config import get_settings
from app.core.errors import ApiError
from app.db import get_database, is_db_available, mark_db_unavailable
from app.models.schemas import LatLon, RouteRequest, RouteSummary

logger = logging.getLogger("fogguard.routing")

OSRM_BASE_URL = "https://router.project-osrm.org/route/v1/driving"
HTTP_TIMEOUT_SECONDS = 8.0
CACHE_TTL_HOURS = 24
MAX_MEMORY_ROUTES = 64
_MEMORY_ROUTES: OrderedDict[str, dict[str, Any]] = OrderedDict()


def store_fallback_route(doc: dict[str, Any]) -> None:
    """Keep a bounded in-memory copy of live OSRM routes for DB-outage resilience."""
    rid = str(doc["route_id"])
    _MEMORY_ROUTES[rid] = dict(doc)
    _MEMORY_ROUTES.move_to_end(rid)
    while len(_MEMORY_ROUTES) > MAX_MEMORY_ROUTES:
        _MEMORY_ROUTES.popitem(last=False)


def get_fallback_route(route_id: str) -> dict[str, Any] | None:
    doc = _MEMORY_ROUTES.get(route_id)
    if doc is not None and _is_fresh(doc, datetime.now(timezone.utc)):
        return dict(doc)
    return None


def build_route_id(origin: LatLon, destination: LatLon) -> str:
    """Create a deterministic route identifier for rounded endpoints."""
    key_str = f"{origin.lat:.4f},{origin.lon:.4f}->{destination.lat:.4f},{destination.lon:.4f}"
    digest = hashlib.sha256(key_str.encode("utf-8")).hexdigest()[:12]
    return f"route-{digest}"


def _is_fresh(doc: dict[str, Any], now: datetime) -> bool:
    created_at = doc.get("created_at")
    if not isinstance(created_at, datetime):
        return False
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    return created_at + timedelta(hours=CACHE_TTL_HOURS) > now


def _doc_to_route_summary(doc: dict[str, Any]) -> RouteSummary:
    return RouteSummary(
        route_id=str(doc["route_id"]),
        from_=LatLon(**doc["from"]),
        to=LatLon(**doc["to"]),
        country_code=doc.get("country_code"),
        distance_km=doc.get("distance_km"),
        duration_min=doc.get("duration_min"),
        geometry=doc.get("geometry"),
    )


async def _update_osrm_health(
    db: Any, status: str, now_iso: str, detail: str | None = None
) -> None:
    if db is None:
        return
    payload: dict[str, Any] = {
        "$set": {
            "source": "osrm",
            "status": status,
            "updated_at": now_iso,
            "detail": detail,
        }
    }
    if status == "ok":
        payload["$set"]["last_success_at"] = now_iso
    try:
        await db["source_health"].update_one({"source": "osrm"}, payload, upsert=True)
    except PyMongoError as exc:
        logger.warning("Unable to update source_health for osrm: %s", type(exc).__name__)


async def _request_osrm(
    client: httpx.AsyncClient, origin: LatLon, destination: LatLon
) -> dict[str, Any]:
    """Call public OSRM API with 8 s timeout, User-Agent header, and 1 retry."""
    url = f"{OSRM_BASE_URL}/{origin.lon:.6f},{origin.lat:.6f};{destination.lon:.6f},{destination.lat:.6f}"
    params = {"overview": "full", "geometries": "geojson", "steps": "false"}
    headers = {
        "User-Agent": get_settings().NOMINATIM_USER_AGENT,
        "Accept": "application/json",
    }
    last_exc: Exception | None = None
    for attempt in range(2):
        try:
            response = await client.get(
                url, params=params, headers=headers, timeout=HTTP_TIMEOUT_SECONDS
            )
            response.raise_for_status()
            return response.json()
        except (httpx.TimeoutException, httpx.TransportError, httpx.HTTPStatusError) as exc:
            last_exc = exc
            if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code < 500:
                break
            if attempt == 0:
                logger.warning("OSRM routing failed (%s); retrying once", type(exc).__name__)
    assert last_exc is not None
    raise last_exc


class RoutingService:
    """Async OSRM driving route client persisting geometries in MongoDB routes."""

    def __init__(self, db: Any | None = None, http_client: httpx.AsyncClient | None = None) -> None:
        self._db = db
        self._http_client = http_client

    def _resolve_db(self) -> Any:
        if self._db is not None:
            return self._db
        return get_database() if is_db_available() else None

    async def get_or_create_route(self, payload: RouteRequest) -> RouteSummary:
        db = self._resolve_db()
        now = datetime.now(timezone.utc)
        now_iso = now.isoformat()
        route_id = build_route_id(payload.from_, payload.to)

        cached = None
        if db is not None:
            try:
                cached = await db["routes"].find_one({"route_id": route_id})
            except PyMongoError as exc:
                if self._db is None:
                    mark_db_unavailable()
                    db = None
                logger.warning("Unable to read routes cache: %s", type(exc).__name__)
        if cached is None:
            cached = get_fallback_route(route_id)

        if cached and _is_fresh(cached, now):
            logger.info("route cache hit route_id=%s", route_id)
            store_fallback_route(cached)
            return _doc_to_route_summary(cached)

        try:
            if self._http_client is not None:
                raw = await _request_osrm(self._http_client, payload.from_, payload.to)
            else:
                async with httpx.AsyncClient() as client:
                    raw = await _request_osrm(client, payload.from_, payload.to)

            routes_list = raw.get("routes") or []
            if not routes_list:
                raise ApiError(404, "ROUTE_NOT_FOUND", "No drivable route found between these coordinates.")

            primary = routes_list[0]
            coords_lon_lat = (primary.get("geometry") or {}).get("coordinates") or []
            geometry = [[round(float(lat), 6), round(float(lon), 6)] for lon, lat in coords_lon_lat]
            if len(geometry) < 2:
                geometry = [
                    [payload.from_.lat, payload.from_.lon],
                    [payload.to.lat, payload.to.lon],
                ]

            distance_km = round(float(primary.get("distance", 0.0)) / 1000.0, 2)
            duration_min = round(float(primary.get("duration", 0.0)) / 60.0, 1)

            doc = {
                "route_id": route_id,
                "from": payload.from_.model_dump(),
                "to": payload.to.model_dump(),
                "country_code": None,
                "distance_km": distance_km,
                "duration_min": duration_min,
                "geometry": geometry,
                "created_at": now,
            }
            store_fallback_route(doc)
            if db is not None:
                try:
                    await db["routes"].update_one({"route_id": route_id}, {"$set": doc}, upsert=True)
                except PyMongoError as exc:
                    if self._db is None:
                        mark_db_unavailable()
                        db = None
                    logger.warning("Unable to persist route %s: %s", route_id, type(exc).__name__)
            await _update_osrm_health(db, "ok", now_iso, "OSRM routing active")
            return _doc_to_route_summary(doc)
        except ApiError:
            raise
        except Exception as exc:
            logger.warning("OSRM route lookup failed (%s)", type(exc).__name__)
            if cached:
                await _update_osrm_health(
                    db, "degraded", now_iso, f"Serving cached route ({type(exc).__name__})"
                )
                return _doc_to_route_summary(cached)
            await _update_osrm_health(
                db, "down", now_iso, f"OSRM unavailable ({type(exc).__name__})"
            )
            raise ApiError(
                502,
                "OSRM_UNAVAILABLE",
                "Routing service is unavailable and no cached route exists.",
            ) from exc
