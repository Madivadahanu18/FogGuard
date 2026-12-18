"""Multi-source fog data fusion combining Open-Meteo forecasts with driver reports."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from app.core.errors import ApiError
from app.core.fog import FogLevel, classify_fog_level, compute_advisory_speed_kmh
from app.core.geo import haversine_km
from app.models.schemas import ConfidenceLevel, Segment, Weather
from app.services.open_meteo import OpenMeteoService
from app.services.segments import split_polyline_into_segments

REPORT_RADIUS_KM = 1.5
VISIBILITY_CLASS_TO_METRES: dict[FogLevel, float] = {
    "very_dense": 30.0,
    "dense": 100.0,
    "moderate": 300.0,
    "mist": 700.0,
    "none_reported": 1200.0,
}


def fuse_segment_observations(
    raw_segment: dict[str, Any],
    weather: Weather | None,
    nearby_reports: list[dict[str, Any]],
    now_iso: str,
) -> Segment:
    """Fuse Open-Meteo visibility and nearby active reports into one ~2 km Segment."""
    vis_candidates: list[float] = []
    sources: list[str] = []
    has_confirmed_report = False

    if weather is not None:
        sources.append("open-meteo" if not weather.stale else "open-meteo-cache")
        if weather.visibility_m is not None:
            vis_candidates.append(float(weather.visibility_m))

    for report in nearby_reports:
        sources.append("driver-report")
        if report.get("confirmed") or report.get("status") == "confirmed" or int(report.get("confirmations", 0)) >= 2:
            has_confirmed_report = True
        vis_cls = report.get("visibility_class")
        if isinstance(vis_cls, str) and vis_cls in VISIBILITY_CLASS_TO_METRES:
            vis_candidates.append(VISIBILITY_CLASS_TO_METRES[vis_cls])  # type: ignore[index]

    visibility_m = min(vis_candidates) if vis_candidates else None
    level = classify_fog_level(visibility_m)
    advisory_speed = compute_advisory_speed_kmh(visibility_m)

    confidence: ConfidenceLevel
    if weather is not None and not weather.stale and (has_confirmed_report or len(nearby_reports) > 0):
        confidence = "high"
    elif (weather is not None and not weather.stale) or has_confirmed_report:
        confidence = "medium"
    else:
        confidence = "low"

    dedup_sources = list(dict.fromkeys(sources)) or ["none"]
    updated_at = weather.fetched_at if weather is not None else now_iso

    return Segment(
        segment_id=str(raw_segment["segment_id"]),
        index=int(raw_segment["index"]),
        start_km=float(raw_segment["start_km"]),
        end_km=float(raw_segment["end_km"]),
        visibility_m=round(visibility_m, 1) if visibility_m is not None else None,
        level=level,
        advisory_speed_kmh=advisory_speed,
        confidence=confidence,
        sources=dedup_sources,
        updated_at=updated_at,
        coordinates=raw_segment["coordinates"],
    )


async def build_route_segments(
    db: Any,
    route_id: str,
    weather_service: OpenMeteoService | None = None,
) -> list[Segment]:
    """Load route geometry, split into ~2 km segments, fetch weather & reports, and fuse."""
    route_doc = await db["routes"].find_one({"route_id": route_id})
    if not route_doc:
        raise ApiError(404, "ROUTE_NOT_FOUND", "Route not found or expired.")

    geometry = route_doc.get("geometry") or []
    raw_segments = split_polyline_into_segments(route_id, geometry)
    if not raw_segments:
        return []

    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()

    weather_svc = weather_service or OpenMeteoService(db=db)
    sample_points = [(seg["mid_lat"], seg["mid_lon"]) for seg in raw_segments]
    weathers: list[Weather | None]
    try:
        weathers = list(await weather_svc.get_many(sample_points))
    except ApiError:
        weathers = [None] * len(raw_segments)

    lats = [p[0] for p in sample_points]
    lons = [p[1] for p in sample_points]
    pad_deg = 0.05
    reports: list[dict[str, Any]] = []
    if db is not None:
        cursor = db["reports"].find(
            {
                "location": {
                    "$geoWithin": {
                        "$box": [
                            [min(lons) - pad_deg, min(lats) - pad_deg],
                            [max(lons) + pad_deg, max(lats) + pad_deg],
                        ]
                    }
                },
                "status": {"$ne": "dismissed"},
                "dismissed": {"$ne": True},
                "expires_at": {"$gt": now},
            }
        )
        reports = await cursor.to_list(length=500)

    fused: list[Segment] = []
    for idx, seg in enumerate(raw_segments):
        weather = weathers[idx] if idx < len(weathers) else None
        near = [
            rep
            for rep in reports
            if haversine_km(seg["mid_lat"], seg["mid_lon"], float(rep["lat"]), float(rep["lon"]))
            <= REPORT_RADIUS_KM
        ]
        fused.append(fuse_segment_observations(seg, weather, near, now_iso))

    return fused
