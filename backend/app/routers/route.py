"""Geocode, route planning, ~2 km segments, and stopped-traffic router."""

from __future__ import annotations

from fastapi import APIRouter, Path as PathParam, Query

from app.db import get_database, is_db_available
from app.models.schemas import GeocodeResult, RouteRequest, RouteSummary, Segment, StoppedTraffic
from app.services.fusion import build_route_segments
from app.services.geocode import GeocodeService
from app.services.routing import RoutingService
from app.services.stopped_traffic import get_stopped_traffic_for_route

router = APIRouter(prefix="/api", tags=["route"])


@router.get("/geocode", response_model=list[GeocodeResult])
async def geocode_place(
    q: str = Query(..., min_length=2, max_length=120),
) -> list[GeocodeResult]:
    """Search place names via rate-limited Nominatim (1 req/s + User-Agent + 24 h cache)."""
    service = GeocodeService()
    return await service.search(q)


@router.post("/route", response_model=RouteSummary)
async def create_route(payload: RouteRequest) -> RouteSummary:
    """Compute a driving route via OSRM and cache its geometry in MongoDB."""
    service = RoutingService()
    return await service.get_or_create_route(payload)


@router.get("/route/{route_id}/segments", response_model=list[Segment])
async def get_route_segments(
    route_id: str = PathParam(..., min_length=1, max_length=128),
) -> list[Segment]:
    """Return ~2 km segments along the route fused with Open-Meteo and nearby reports."""
    db = get_database() if is_db_available() else None
    return await build_route_segments(db, route_id)


@router.get("/route/{route_id}/stopped-traffic", response_model=list[StoppedTraffic])
async def get_stopped_traffic(
    route_id: str = PathParam(..., min_length=1, max_length=128),
) -> list[StoppedTraffic]:
    db = get_database() if is_db_available() else None
    return await get_stopped_traffic_for_route(db, route_id)
