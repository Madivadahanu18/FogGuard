"""Open-Meteo async client with MongoDB obs_cache, stale fallback, and source_health tracking."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from pymongo.errors import PyMongoError

from app.core.errors import ApiError
from app.core.fog import (
    FORECAST_SOURCE_TYPE,
    classify_fog_level,
    is_fog_likely,
    map_weather_code_text,
)
from app.db import get_database, is_db_available, mark_db_unavailable
from app.models.schemas import Weather, WeatherHourlyPoint

logger = logging.getLogger("fogguard.open_meteo")

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
CURRENT_FIELDS = (
    "temperature_2m,relative_humidity_2m,dew_point_2m,weather_code,wind_speed_10m,visibility,is_day"
)
HOURLY_FIELDS = "visibility,weather_code"
CACHE_TTL_MINUTES = 30
BATCH_CHUNK_SIZE = 50
HTTP_TIMEOUT_SECONDS = 8.0


def build_cache_key(lat: float, lon: float) -> str:
    """Round coordinates to nearest 0.05 deg grid cell for shared cache hits."""
    rounded_lat = round(round(lat / 0.05) * 0.05, 2)
    rounded_lon = round(round(lon / 0.05) * 0.05, 2)
    return f"om:{rounded_lat:.2f}:{rounded_lon:.2f}"


def _parse_open_meteo_payload(payload: dict[str, Any], req_lat: float, req_lon: float, fetched_at: str) -> Weather:
    current = payload.get("current") or {}
    hourly_raw = payload.get("hourly") or {}

    temperature_c = float(current["temperature_2m"])
    relative_humidity = float(current["relative_humidity_2m"])
    dew_point_c = float(current["dew_point_2m"])
    wind_speed_kmh = float(current["wind_speed_10m"])
    weather_code = int(current["weather_code"])
    visibility_val = current.get("visibility")
    visibility_m = float(visibility_val) if visibility_val is not None else None
    is_day = bool(current.get("is_day", 0))
    observed_at = str(current.get("time") or fetched_at)

    times = hourly_raw.get("time") or []
    vis_list = hourly_raw.get("visibility") or []
    code_list = hourly_raw.get("weather_code") or []
    hourly_points: list[WeatherHourlyPoint] = []
    for idx, t in enumerate(times[:12]):
        vis_item = vis_list[idx] if idx < len(vis_list) else None
        code_item = code_list[idx] if idx < len(code_list) else weather_code
        hourly_points.append(
            WeatherHourlyPoint(
                time=str(t),
                visibility_m=float(vis_item) if vis_item is not None else None,
                weather_code=int(code_item) if code_item is not None else weather_code,
            )
        )

    return Weather(
        lat=req_lat,
        lon=req_lon,
        observed_at=observed_at,
        temperature_c=temperature_c,
        relative_humidity=relative_humidity,
        dew_point_c=dew_point_c,
        wind_speed_kmh=wind_speed_kmh,
        weather_code=weather_code,
        weather_text=map_weather_code_text(weather_code),
        is_day=is_day,
        visibility_m=visibility_m,
        fog_level=classify_fog_level(visibility_m),
        fog_likely=is_fog_likely(weather_code, relative_humidity, temperature_c, dew_point_c),
        hourly=hourly_points,
        source="open-meteo",
        fetched_at=fetched_at,
        stale=False,
    )


async def _read_cache(db: Any, key: str) -> dict[str, Any] | None:
    if db is None:
        return None
    try:
        return await db["obs_cache"].find_one({"key": key})
    except PyMongoError as exc:
        logger.warning("Unable to read obs_cache for %s: %s", key, type(exc).__name__)
        return None


async def _write_cache(db: Any, key: str, weather: Weather, now: datetime) -> None:
    if db is None:
        return
    expires_at = now + timedelta(minutes=CACHE_TTL_MINUTES)
    doc = {
        "key": key,
        "source": "open-meteo",
        "source_type": FORECAST_SOURCE_TYPE,
        "data": weather.model_dump(),
        "fetched_at": now,
        "expires_at": expires_at,
    }
    try:
        await db["obs_cache"].update_one({"key": key}, {"$set": doc}, upsert=True)
    except PyMongoError as exc:
        logger.warning("Unable to write obs_cache for %s: %s", key, type(exc).__name__)


async def _update_source_health(
    db: Any, status: str, now_iso: str, detail: str | None = None
) -> None:
    if db is None:
        return
    update_doc: dict[str, Any] = {
        "$set": {
            "source": "open-meteo",
            "status": status,
            "updated_at": now_iso,
            "detail": detail,
        }
    }
    if status == "ok":
        update_doc["$set"]["last_success_at"] = now_iso
    try:
        await db["source_health"].update_one({"source": "open-meteo"}, update_doc, upsert=True)
    except PyMongoError as exc:
        logger.warning("Unable to update source_health for open-meteo: %s", type(exc).__name__)


def _cached_doc_to_weather(doc: dict[str, Any], lat: float, lon: float, stale: bool) -> Weather:
    data = dict(doc["data"])
    data["lat"] = lat
    data["lon"] = lon
    data["stale"] = stale
    return Weather(**data)


def _is_fresh(doc: dict[str, Any], now: datetime) -> bool:
    expires_at = doc.get("expires_at")
    if not isinstance(expires_at, datetime):
        return False
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    return expires_at > now


async def _request_open_meteo(
    client: httpx.AsyncClient,
    params: dict[str, Any],
) -> Any:
    """Execute GET against Open-Meteo with 8 s timeout and 1 automatic retry."""
    last_exc: Exception | None = None
    for attempt in range(2):
        try:
            response = await client.get(OPEN_METEO_URL, params=params, timeout=HTTP_TIMEOUT_SECONDS)
            response.raise_for_status()
            return response.json()
        except (httpx.TimeoutException, httpx.TransportError, httpx.HTTPStatusError) as exc:
            last_exc = exc
            if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code < 500:
                break
            if attempt == 0:
                logger.warning("Open-Meteo request failed (%s); retrying once", type(exc).__name__)
    assert last_exc is not None
    raise last_exc


class OpenMeteoService:
    """Service orchestrating live Open-Meteo queries, batching, caching, and health metrics."""

    def __init__(self, db: Any | None = None, http_client: httpx.AsyncClient | None = None) -> None:
        self._db = db
        self._http_client = http_client

    def _resolve_db(self) -> Any:
        if self._db is not None:
            return self._db
        return get_database() if is_db_available() else None

    async def get_point(self, lat: float, lon: float) -> Weather:
        """Fetch current + 12 h visibility/weather for a single coordinate, using 30 min cache."""
        db = self._resolve_db()
        now = datetime.now(timezone.utc)
        now_iso = now.isoformat()
        key = build_cache_key(lat, lon)

        cached = await _read_cache(db, key)
        if cached and _is_fresh(cached, now):
            logger.info("cache hit key=%s", key)
            return _cached_doc_to_weather(cached, lat, lon, stale=False)

        params = {
            "latitude": f"{lat:.6f}",
            "longitude": f"{lon:.6f}",
            "current": CURRENT_FIELDS,
            "hourly": HOURLY_FIELDS,
            "forecast_hours": 12,
            "timezone": "auto",
        }

        try:
            if self._http_client is not None:
                payload = await _request_open_meteo(self._http_client, params)
            else:
                async with httpx.AsyncClient() as client:
                    payload = await _request_open_meteo(client, params)

            if isinstance(payload, list):
                payload = payload[0]

            weather = _parse_open_meteo_payload(payload, lat, lon, now_iso)
            await _write_cache(db, key, weather, now)
            await _update_source_health(db, "ok", now_iso, "CC BY 4.0 Open-Meteo forecast active")
            return weather
        except Exception as exc:
            logger.warning("Open-Meteo get_point failed (%s)", type(exc).__name__)
            if cached:
                await _update_source_health(
                    db, "degraded", now_iso, f"Serving stale cache ({type(exc).__name__})"
                )
                return _cached_doc_to_weather(cached, lat, lon, stale=True)

            await _update_source_health(
                db, "down", now_iso, f"Upstream unavailable ({type(exc).__name__})"
            )
            raise ApiError(
                502,
                "OPEN_METEO_UNAVAILABLE",
                "Open-Meteo weather service is unreachable and no cached observation exists.",
            ) from exc

    async def get_many(self, points: list[tuple[float, float]]) -> list[Weather]:
        """Fetch weather for many points using 50-coordinate batches and per-grid caching."""
        if not points:
            return []

        db = self._resolve_db()
        now = datetime.now(timezone.utc)
        now_iso = now.isoformat()
        results: list[Weather | None] = [None] * len(points)
        stale_by_index: dict[int, dict[str, Any]] = {}
        misses_by_key: dict[str, list[tuple[int, float, float]]] = {}

        for idx, (lat, lon) in enumerate(points):
            key = build_cache_key(lat, lon)
            cached = await _read_cache(db, key)
            if cached and _is_fresh(cached, now):
                logger.info("cache hit key=%s", key)
                results[idx] = _cached_doc_to_weather(cached, lat, lon, stale=False)
                continue
            if cached:
                stale_by_index[idx] = cached
            misses_by_key.setdefault(key, []).append((idx, lat, lon))

        unique_misses = [group[0] for group in misses_by_key.values()]
        for start in range(0, len(unique_misses), BATCH_CHUNK_SIZE):
            chunk = unique_misses[start : start + BATCH_CHUNK_SIZE]
            lat_param = ",".join(f"{lat:.6f}" for _, lat, _ in chunk)
            lon_param = ",".join(f"{lon:.6f}" for _, _, lon in chunk)
            params = {
                "latitude": lat_param,
                "longitude": lon_param,
                "current": CURRENT_FIELDS,
                "hourly": HOURLY_FIELDS,
                "forecast_hours": 12,
                "timezone": "auto",
            }
            try:
                if self._http_client is not None:
                    raw_payload = await _request_open_meteo(self._http_client, params)
                else:
                    async with httpx.AsyncClient() as client:
                        raw_payload = await _request_open_meteo(client, params)

                payload_items = raw_payload if isinstance(raw_payload, list) else [raw_payload]
                if len(payload_items) != len(chunk):
                    raise ValueError(
                        f"Expected {len(chunk)} Open-Meteo items, got {len(payload_items)}"
                    )

                for (_, rep_lat, rep_lon), item_payload in zip(chunk, payload_items):
                    key = build_cache_key(rep_lat, rep_lon)
                    for idx, orig_lat, orig_lon in misses_by_key[key]:
                        weather = _parse_open_meteo_payload(item_payload, orig_lat, orig_lon, now_iso)
                        results[idx] = weather
                    rep_weather = _parse_open_meteo_payload(item_payload, rep_lat, rep_lon, now_iso)
                    await _write_cache(db, key, rep_weather, now)

                await _update_source_health(db, "ok", now_iso, "Open-Meteo batch forecast active")
            except Exception as exc:
                logger.warning("Open-Meteo get_many chunk failed (%s)", type(exc).__name__)
                chunk_had_uncached = False
                for _, rep_lat, rep_lon in chunk:
                    key = build_cache_key(rep_lat, rep_lon)
                    for idx, orig_lat, orig_lon in misses_by_key[key]:
                        cached_doc = stale_by_index.get(idx)
                        if cached_doc is not None:
                            results[idx] = _cached_doc_to_weather(
                                cached_doc, orig_lat, orig_lon, stale=True
                            )
                        else:
                            chunk_had_uncached = True
                if chunk_had_uncached:
                    await _update_source_health(
                        db, "down", now_iso, f"Batch fetch failed ({type(exc).__name__})"
                    )
                    raise ApiError(
                        502,
                        "OPEN_METEO_UNAVAILABLE",
                        "Open-Meteo weather batch fetch failed with no cached fallback.",
                    ) from exc
                await _update_source_health(
                    db, "degraded", now_iso, f"Serving stale batch cache ({type(exc).__name__})"
                )

        return [item for item in results if item is not None]
