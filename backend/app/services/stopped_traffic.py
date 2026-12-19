"""Stopped-traffic cluster detection along a route from recent anonymous telemetry."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from pymongo.errors import PyMongoError

from app.core.geo import haversine_km, snap_point_to_polyline
from app.db import mark_db_unavailable
from app.models.schemas import StoppedTraffic
from app.services.routing import get_fallback_route

RECENT_WINDOW_MINUTES = 3
PRIOR_SPEED_WINDOW_MINUTES = 5
MAX_ROUTE_OFFSET_KM = 0.1  # 100 m
STOPPED_SPEED_MAX_KMH = 10.0
PRIOR_MOVING_MIN_KMH = 40.0
CLUSTER_RADIUS_KM = 0.3  # 300 m


def _as_utc(value: Any) -> datetime:
    if isinstance(value, datetime):
        return value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc)


def detect_stopped_traffic(
    route_id: str,
    route_geometry: list[list[float]],
    telemetry_pings: list[dict[str, Any]],
    now: datetime | None = None,
) -> list[StoppedTraffic]:
    """Detect road segments where >=2 devices slow <10 km/h within 300 m after >40 km/h prior speed."""
    if len(route_geometry) < 2 or not telemetry_pings:
        return []

    ref_now = now or datetime.now(timezone.utc)
    recent_cutoff = ref_now - timedelta(minutes=RECENT_WINDOW_MINUTES)
    prior_cutoff = recent_cutoff - timedelta(minutes=PRIOR_SPEED_WINDOW_MINUTES)

    latest_stopped_by_device: dict[str, dict[str, Any]] = {}
    had_fast_prior_by_device: set[str] = set()

    for ping in telemetry_pings:
        device_id = str(ping.get("device_id", ""))
        if not device_id:
            continue
        ts = _as_utc(ping.get("created_at"))
        lat = float(ping["lat"])
        lon = float(ping["lon"])
        speed = float(ping["speed_kmh"])

        along_km, lateral_km = snap_point_to_polyline(lat, lon, route_geometry)
        if lateral_km > MAX_ROUTE_OFFSET_KM:
            continue

        if ts >= recent_cutoff:
            if speed < STOPPED_SPEED_MAX_KMH:
                prev = latest_stopped_by_device.get(device_id)
                if prev is None or ts > prev["ts"]:
                    latest_stopped_by_device[device_id] = {
                        "device_id": device_id,
                        "lat": lat,
                        "lon": lon,
                        "along_km": along_km,
                        "ts": ts,
                    }
        elif prior_cutoff <= ts < recent_cutoff and speed > PRIOR_MOVING_MIN_KMH:
            had_fast_prior_by_device.add(device_id)

    # Also allow a device whose >40 km/h ping was within the previous 5 min before its stopped ping
    stopped_devices = list(latest_stopped_by_device.values())
    for item in stopped_devices:
        dev = item["device_id"]
        if dev in had_fast_prior_by_device:
            continue
        stop_ts = item["ts"]
        win_start = stop_ts - timedelta(minutes=PRIOR_SPEED_WINDOW_MINUTES)
        for ping in telemetry_pings:
            if str(ping.get("device_id", "")) != dev:
                continue
            pts = _as_utc(ping.get("created_at"))
            if win_start <= pts < stop_ts and float(ping["speed_kmh"]) > PRIOR_MOVING_MIN_KMH:
                had_fast_prior_by_device.add(dev)
                break

    if len(stopped_devices) < 2:
        return []

    visited: set[str] = set()
    incidents: list[StoppedTraffic] = []

    for seed in stopped_devices:
        if seed["device_id"] in visited:
            continue
        cluster = [seed]
        visited.add(seed["device_id"])

        for candidate in stopped_devices:
            cid = candidate["device_id"]
            if cid in visited:
                continue
            if haversine_km(seed["lat"], seed["lon"], candidate["lat"], candidate["lon"]) <= CLUSTER_RADIUS_KM:
                cluster.append(candidate)
                visited.add(cid)

        if len(cluster) < 2:
            continue

        if not any(member["device_id"] in had_fast_prior_by_device for member in cluster):
            continue

        avg_lat = sum(m["lat"] for m in cluster) / len(cluster)
        avg_lon = sum(m["lon"] for m in cluster) / len(cluster)
        avg_along = round(sum(m["along_km"] for m in cluster) / len(cluster), 2)
        latest_ts = max(m["ts"] for m in cluster)
        confidence = "high" if len(cluster) >= 3 else "medium"

        incidents.append(
            StoppedTraffic(
                id=f"stopped-{route_id}-{int(round(avg_along * 10))}",
                route_id=route_id,
                lat=round(avg_lat, 6),
                lon=round(avg_lon, 6),
                distance_along_km=avg_along,
                km_marker=avg_along,
                confidence=confidence,
                severity=confidence,
                detected_at=latest_ts.isoformat(),
            )
        )

    return sorted(incidents, key=lambda item: item.distance_along_km or 0.0)


async def get_stopped_traffic_for_route(db: Any, route_id: str) -> list[StoppedTraffic]:
    """Load route geometry and recent telemetry from MongoDB to detect stopped traffic."""
    route_doc = None
    if db is not None:
        try:
            route_doc = await db["routes"].find_one({"route_id": route_id})
        except PyMongoError:
            mark_db_unavailable()
            db = None
    if route_doc is None:
        route_doc = get_fallback_route(route_id)
    if not route_doc:
        return []
    geometry = route_doc.get("geometry") or []
    if len(geometry) < 2:
        return []

    if db is None:
        return []

    now = datetime.now(timezone.utc)
    lookback = now - timedelta(minutes=RECENT_WINDOW_MINUTES + PRIOR_SPEED_WINDOW_MINUTES)
    try:
        cursor = db["telemetry"].find({"created_at": {"$gte": lookback}})
        pings = await cursor.to_list(length=2000)
    except PyMongoError:
        mark_db_unavailable()
        return []
    return detect_stopped_traffic(route_id, geometry, pings, now=now)
