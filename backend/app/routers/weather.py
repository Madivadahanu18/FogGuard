"""Weather router exposing GET /api/weather?lat&lon via Open-Meteo."""

from __future__ import annotations

from fastapi import APIRouter, Query

from app.models.schemas import Weather
from app.services.open_meteo import OpenMeteoService

router = APIRouter(prefix="/api", tags=["weather"])


@router.get("/weather", response_model=Weather)
async def get_weather(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
) -> Weather:
    """Return current visibility, fog likelihood, and 12-hour forecast from Open-Meteo."""
    service = OpenMeteoService()
    return await service.get_point(lat=lat, lon=lon)
