"""Anonymous vehicle telemetry ingestion router (TTL 15 min)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Response

from app.core.geo import geojson_point
from app.db import get_database
from app.models.schemas import TelemetryInput

router = APIRouter(prefix="/api", tags=["telemetry"])


async def record_telemetry_ping(db: Any, payload: TelemetryInput) -> None:
    """Persist anonymous telemetry point with GeoJSON Point and UTC created_at."""
    doc = {
        "device_id": payload.device_id,
        "lat": payload.lat,
        "lon": payload.lon,
        "location": geojson_point(payload.lat, payload.lon),
        "speed_kmh": payload.speed_kmh,
        "heading": payload.heading,
        "created_at": datetime.now(timezone.utc),
    }
    await db["telemetry"].insert_one(doc)


@router.post("/telemetry", status_code=204)
async def post_telemetry(payload: TelemetryInput) -> Response:
    await record_telemetry_ping(get_database(), payload)
    return Response(status_code=204)
