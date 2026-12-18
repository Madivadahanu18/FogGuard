"""Geospatial helpers (haversine distance, GeoJSON points, and polyline projection)."""

from __future__ import annotations

import math
from typing import Any

EARTH_RADIUS_KM = 6371.0088


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in kilometres between two WGS84 coordinates."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_lat = math.radians(lat2 - lat1)
    d_lon = math.radians(lon2 - lon1)
    a = math.sin(d_lat / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lon / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def geojson_point(lat: float, lon: float) -> dict[str, Any]:
    """Return a GeoJSON Point ordered [longitude, latitude] for MongoDB 2dsphere indexes."""
    return {"type": "Point", "coordinates": [lon, lat]}


def _project_local_km(origin_lat: float, origin_lon: float, lat: float, lon: float) -> tuple[float, float]:
    mean_lat_rad = math.radians((origin_lat + lat) / 2.0)
    km_per_deg_lat = 110.574
    km_per_deg_lon = 111.32 * math.cos(mean_lat_rad)
    return ((lon - origin_lon) * km_per_deg_lon, (lat - origin_lat) * km_per_deg_lat)


def snap_point_to_polyline(
    lat: float, lon: float, geometry: list[list[float]]
) -> tuple[float, float]:
    """Return (distance_along_km, lateral_distance_km) onto a [lat, lon] route polyline."""
    if not geometry:
        return (0.0, float("inf"))
    if len(geometry) == 1:
        return (0.0, haversine_km(lat, lon, geometry[0][0], geometry[0][1]))

    cumulative = [0.0]
    legs: list[float] = []
    running = 0.0
    for i in range(len(geometry) - 1):
        d = haversine_km(geometry[i][0], geometry[i][1], geometry[i + 1][0], geometry[i + 1][1])
        legs.append(d)
        running += d
        cumulative.append(running)

    best_lateral = float("inf")
    best_along = 0.0
    for i in range(len(geometry) - 1):
        a_lat, a_lon = geometry[i][0], geometry[i][1]
        b_lat, b_lon = geometry[i + 1][0], geometry[i + 1][1]
        ab_x, ab_y = _project_local_km(a_lat, a_lon, b_lat, b_lon)
        ap_x, ap_y = _project_local_km(a_lat, a_lon, lat, lon)
        ab_len_sq = ab_x * ab_x + ab_y * ab_y
        t = max(0.0, min(1.0, (ap_x * ab_x + ap_y * ab_y) / ab_len_sq)) if ab_len_sq > 0 else 0.0
        proj_lat = a_lat + (b_lat - a_lat) * t
        proj_lon = a_lon + (b_lon - a_lon) * t
        lateral = haversine_km(lat, lon, proj_lat, proj_lon)
        if lateral < best_lateral:
            best_lateral = lateral
            best_along = cumulative[i] + legs[i] * t

    return (best_along, best_lateral)
