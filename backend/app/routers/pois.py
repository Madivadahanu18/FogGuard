"""POIs and country emergency numbers router."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from fastapi import APIRouter, Query

from app.models.schemas import EmergencyNumbers, Poi
from app.services.overpass import OverpassService, parse_poi_types

router = APIRouter(prefix="/api", tags=["pois"])

EMERGENCY_NUMBERS_PATH = Path(__file__).resolve().parents[1] / "data" / "emergency_numbers.json"


@lru_cache(maxsize=1)
def _load_emergency_numbers_map() -> dict[str, dict[str, str]]:
    with EMERGENCY_NUMBERS_PATH.open("r", encoding="utf-8") as fh:
        return json.load(fh)


@router.get("/pois", response_model=list[Poi])
async def get_pois(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius_km: float = Query(10.0, gt=0, le=25.0),
    types: str | None = Query(default=None, max_length=120),
) -> list[Poi]:
    """Fetch medical, off-road stop, and police POIs around (lat, lon), sorted by distance."""
    parsed_types = parse_poi_types(types)
    service = OverpassService()
    return await service.get_pois(lat=lat, lon=lon, radius_km=radius_km, types=parsed_types)


@router.get("/emergency-numbers", response_model=EmergencyNumbers)
async def get_emergency_numbers(
    country_code: str = Query("IN", min_length=2, max_length=8),
) -> EmergencyNumbers:
    """Return static emergency helplines for the given ISO country code."""
    table = _load_emergency_numbers_map()
    code = country_code.strip().upper()
    entry = table.get(code) or table["DEFAULT"]
    return EmergencyNumbers(**entry)
