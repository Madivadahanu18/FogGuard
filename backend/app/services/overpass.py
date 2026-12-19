"""Overpass API POI client with 24 h pois_cache, off-road / trauma rules, and verifications."""

from __future__ import annotations

import logging
import math
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from pymongo.errors import PyMongoError

from app.config import get_settings
from app.core.errors import ApiError
from app.core.geo import haversine_km
from app.db import get_database, is_db_available
from app.models.schemas import Poi, PoiType

logger = logging.getLogger("fogguard.overpass")

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
OVERPASS_TIMEOUT_SECONDS = 25.0
CACHE_TTL_HOURS = 24
ALL_POI_TYPES: tuple[PoiType, ...] = (
    "hospital",
    "clinic",
    "fuel",
    "rest_area",
    "services",
    "police",
)
OFF_ROAD_TYPES: set[PoiType] = {"fuel", "rest_area", "services"}


def build_pois_cache_key(
    lat: float, lon: float, radius_km: float, types: list[PoiType]
) -> str:
    """Build deterministic cache key using 0.05-degree grid, rounded radius, and sorted types."""
    r_lat = round(round(lat / 0.05) * 0.05, 2)
    r_lon = round(round(lon / 0.05) * 0.05, 2)
    r_km = round(radius_km, 1)
    type_key = ",".join(sorted(set(types)))
    return f"pois:{r_lat:.2f}:{r_lon:.2f}:{r_km}:{type_key}"


def parse_poi_types(raw_types: str | None) -> list[PoiType]:
    """Validate and normalize requested comma-separated POI types."""
    if not raw_types or not raw_types.strip():
        return list(ALL_POI_TYPES)
    parsed: list[PoiType] = []
    valid = set(ALL_POI_TYPES)
    for part in raw_types.split(","):
        token = part.strip().lower()
        if not token:
            continue
        if token not in valid:
            raise ApiError(422, "INVALID_POI_TYPE", f"Unsupported POI type: {token}")
        if token not in parsed:
            parsed.append(token)  # type: ignore[arg-type]
    return parsed or list(ALL_POI_TYPES)


def build_overpass_query(lat: float, lon: float, radius_km: float, types: list[PoiType]) -> str:
    """Build fast bounding-box Overpass QL query using 'out center;'."""
    d_lat = radius_km / 110.574
    cos_lat = max(0.05, abs(math.cos(math.radians(lat))))
    d_lon = radius_km / (111.32 * cos_lat)
    south = max(-90.0, lat - d_lat)
    west = max(-180.0, lon - d_lon)
    north = min(90.0, lat + d_lat)
    east = min(180.0, lon + d_lon)

    clauses: list[str] = []
    amenity_values: list[str] = []
    for t in types:
        if t == "hospital":
            amenity_values.append("hospital")
        elif t == "clinic":
            amenity_values.extend(["clinic", "doctors"])
        elif t == "fuel":
            amenity_values.append("fuel")
        elif t == "police":
            amenity_values.append("police")

    if amenity_values:
        pattern = "|".join(sorted(set(amenity_values)))
        clauses.append(f'node["amenity"~"^({pattern})$"];way["amenity"~"^({pattern})$"];')

    highway_values = [t for t in types if t in ("rest_area", "services")]
    if highway_values:
        pattern = "|".join(sorted(set(highway_values)))
        clauses.append(f'node["highway"~"^({pattern})$"];way["highway"~"^({pattern})$"];')

    union_body = "".join(clauses)
    return f"[out:json][timeout:25][bbox:{south:.5f},{west:.5f},{north:.5f},{east:.5f}];({union_body});out center;"


def _extract_poi_type(tags: dict[str, Any]) -> PoiType | None:
    amenity = str(tags.get("amenity", "")).strip().lower()
    highway = str(tags.get("highway", "")).strip().lower()
    if amenity == "hospital":
        return "hospital"
    if amenity in ("clinic", "doctors"):
        return "clinic"
    if amenity == "fuel":
        return "fuel"
    if amenity == "police":
        return "police"
    if highway == "rest_area":
        return "rest_area"
    if highway == "services":
        return "services"
    return None


def _is_trauma_capable(tags: dict[str, Any], poi_type: PoiType) -> bool | None:
    if poi_type != "hospital":
        return None
    emergency = str(tags.get("emergency", "")).strip().lower()
    speciality = str(tags.get("healthcare:speciality", "")).strip().lower()
    if emergency == "yes":
        return True
    if "trauma" in speciality or "emergency" in speciality:
        return True
    return False


def _extract_phone(tags: dict[str, Any]) -> str | None:
    for key in ("phone", "contact:phone", "mobile", "contact:mobile"):
        val = tags.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    return None


def _extract_address(tags: dict[str, Any]) -> str | None:
    full = tags.get("addr:full")
    if isinstance(full, str) and full.strip():
        return full.strip()
    parts = [
        str(tags[k]).strip()
        for k in ("addr:housenumber", "addr:street", "addr:suburb", "addr:city", "addr:state")
        if isinstance(tags.get(k), str) and str(tags.get(k)).strip()
    ]
    return ", ".join(parts) if parts else None


def parse_overpass_elements(
    elements: list[dict[str, Any]],
    req_lat: float,
    req_lon: float,
    allowed_types: set[PoiType],
    verified_ids: set[str] | None = None,
    max_radius_km: float | None = None,
) -> list[Poi]:
    """Convert raw Overpass JSON elements into deduplicated distance-sorted Poi objects."""
    verified_lookup = verified_ids or set()
    pois_by_id: dict[str, Poi] = {}

    for elem in elements:
        tags = elem.get("tags") or {}
        if not isinstance(tags, dict):
            continue
        poi_type = _extract_poi_type(tags)
        if poi_type is None or poi_type not in allowed_types:
            continue

        if "lat" in elem and "lon" in elem:
            p_lat = float(elem["lat"])
            p_lon = float(elem["lon"])
        elif isinstance(elem.get("center"), dict):
            p_lat = float(elem["center"]["lat"])
            p_lon = float(elem["center"]["lon"])
        else:
            continue

        elem_type = str(elem.get("type", "node"))
        elem_id = str(elem.get("id", ""))
        poi_id = f"osm-{elem_type}-{elem_id}"
        if poi_id in pois_by_id:
            continue

        name = (
            str(tags.get("name") or "").strip()
            or str(tags.get("operator") or "").strip()
            or str(tags.get("brand") or "").strip()
            or f"{poi_type.replace('_', ' ').title()} ({elem_id})"
        )

        dist_km = round(haversine_km(req_lat, req_lon, p_lat, p_lon), 2)
        if max_radius_km is not None and dist_km > max_radius_km:
            continue
        pois_by_id[poi_id] = Poi(
            id=poi_id,
            name=name,
            type=poi_type,
            lat=p_lat,
            lon=p_lon,
            off_road=poi_type in OFF_ROAD_TYPES,
            verified=poi_id in verified_lookup,
            trauma_capable=_is_trauma_capable(tags, poi_type),
            phone=_extract_phone(tags),
            distance_km=dist_km,
            address=_extract_address(tags),
        )

    return sorted(pois_by_id.values(), key=lambda item: item.distance_km or 0.0)


def _is_fresh(doc: dict[str, Any], now: datetime) -> bool:
    expires_at = doc.get("expires_at")
    if not isinstance(expires_at, datetime):
        return False
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    return expires_at > now


async def _load_verified_ids(db: Any, poi_ids: list[str]) -> set[str]:
    if db is None or not poi_ids:
        return set()
    try:
        cursor = db["poi_verifications"].find(
            {"poi_id": {"$in": poi_ids}, "verified": True},
            {"poi_id": 1},
        )
        docs = await cursor.to_list(length=len(poi_ids))
        return {str(d["poi_id"]) for d in docs if "poi_id" in d}
    except PyMongoError as exc:
        logger.warning("Unable to query poi_verifications: %s", type(exc).__name__)
        return set()


async def _read_pois_cache(db: Any, key: str) -> dict[str, Any] | None:
    if db is None:
        return None
    try:
        return await db["pois_cache"].find_one({"key": key})
    except PyMongoError as exc:
        logger.warning("Unable to read pois_cache for %s: %s", key, type(exc).__name__)
        return None


async def _write_pois_cache(db: Any, key: str, pois: list[Poi], now: datetime) -> None:
    if db is None:
        return
    doc = {
        "key": key,
        "data": [p.model_dump() for p in pois],
        "fetched_at": now,
        "expires_at": now + timedelta(hours=CACHE_TTL_HOURS),
    }
    try:
        await db["pois_cache"].update_one({"key": key}, {"$set": doc}, upsert=True)
    except PyMongoError as exc:
        logger.warning("Unable to write pois_cache for %s: %s", key, type(exc).__name__)


async def _update_overpass_health(
    db: Any, status: str, now_iso: str, detail: str | None = None
) -> None:
    if db is None:
        return
    payload: dict[str, Any] = {
        "$set": {
            "source": "overpass",
            "status": status,
            "updated_at": now_iso,
            "detail": detail,
        }
    }
    if status == "ok":
        payload["$set"]["last_success_at"] = now_iso
    try:
        await db["source_health"].update_one({"source": "overpass"}, payload, upsert=True)
    except PyMongoError as exc:
        logger.warning("Unable to update source_health for overpass: %s", type(exc).__name__)


async def _post_overpass(client: httpx.AsyncClient, query: str) -> dict[str, Any]:
    headers = {
        "User-Agent": get_settings().NOMINATIM_USER_AGENT,
        "Accept": "application/json",
    }
    last_exc: Exception | None = None
    for attempt in range(2):
        try:
            response = await client.post(
                OVERPASS_URL,
                data={"data": query},
                headers=headers,
                timeout=OVERPASS_TIMEOUT_SECONDS,
            )
            response.raise_for_status()
            return response.json()
        except (httpx.TimeoutException, httpx.TransportError, httpx.HTTPStatusError) as exc:
            last_exc = exc
            if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code < 500:
                break
            if attempt == 0:
                logger.warning("Overpass request failed (%s); retrying once", type(exc).__name__)
    assert last_exc is not None
    raise last_exc


class OverpassService:
    """Async Overpass POI service with MongoDB pois_cache and admin verification lookup."""

    def __init__(self, db: Any | None = None, http_client: httpx.AsyncClient | None = None) -> None:
        self._db = db
        self._http_client = http_client

    def _resolve_db(self) -> Any:
        if self._db is not None:
            return self._db
        return get_database() if is_db_available() else None

    async def get_pois_with_meta(
        self, lat: float, lon: float, radius_km: float, types: list[PoiType]
    ) -> tuple[list[Poi], bool]:
        """Fetch POIs within radius_km sorted by distance; return (pois, stale)."""
        db = self._resolve_db()
        now = datetime.now(timezone.utc)
        now_iso = now.isoformat()
        key = build_pois_cache_key(lat, lon, radius_km, types)

        cached = await _read_pois_cache(db, key)
        if cached and _is_fresh(cached, now):
            logger.info("pois cache hit key=%s", key)
            items = [Poi(**item) for item in cached.get("data", [])]
            verified_ids = await _load_verified_ids(db, [p.id for p in items])
            for p in items:
                p.verified = p.id in verified_ids
            return sorted(items, key=lambda p: p.distance_km or 0.0), False

        query = build_overpass_query(lat, lon, radius_km, types)
        try:
            if self._http_client is not None:
                payload = await _post_overpass(self._http_client, query)
            else:
                async with httpx.AsyncClient() as client:
                    payload = await _post_overpass(client, query)

            elements = payload.get("elements") or []
            pois = parse_overpass_elements(
                elements, lat, lon, set(types), max_radius_km=radius_km
            )
            verified_ids = await _load_verified_ids(db, [p.id for p in pois])
            for p in pois:
                p.verified = p.id in verified_ids

            await _write_pois_cache(db, key, pois, now)
            await _update_overpass_health(db, "ok", now_iso, "Overpass API active")
            return pois, False
        except Exception as exc:
            logger.warning("Overpass lookup failed (%s)", type(exc).__name__)
            if cached:
                items = [Poi(**item) for item in cached.get("data", [])]
                verified_ids = await _load_verified_ids(db, [p.id for p in items])
                for p in items:
                    p.verified = p.id in verified_ids
                await _update_overpass_health(
                    db, "degraded", now_iso, f"Serving stale pois_cache ({type(exc).__name__})"
                )
                return sorted(items, key=lambda p: p.distance_km or 0.0), True

            await _update_overpass_health(
                db, "down", now_iso, f"Overpass unavailable ({type(exc).__name__})"
            )
            raise ApiError(
                502,
                "OVERPASS_UNAVAILABLE",
                "Overpass POI service is unavailable and no cached results exist.",
            ) from exc

    async def get_pois(
        self, lat: float, lon: float, radius_km: float, types: list[PoiType]
    ) -> list[Poi]:
        pois, _stale = await self.get_pois_with_meta(lat, lon, radius_km, types)
        return pois
