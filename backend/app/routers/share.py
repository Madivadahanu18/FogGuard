"""SOS live location share router (24 h TTL via shares index)."""

from __future__ import annotations

import secrets
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Path as PathParam, Response

from app.core.errors import ApiError
from app.db import get_database
from app.models.schemas import CreateShareInput, ShareLocation, ShareSession, UpdateShareInput

router = APIRouter(prefix="/api", tags=["share"])


def _iso_utc(dt: Any) -> str:
    if isinstance(dt, datetime):
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.isoformat()
    return str(dt)


async def create_share_session(db: Any, payload: CreateShareInput) -> ShareSession:
    share_id = secrets.token_urlsafe(18)  # 24 URL-safe chars (>= 22)
    now = datetime.now(timezone.utc)
    doc = {
        "share_id": share_id,
        "device_id": payload.device_id,
        "lat": payload.lat,
        "lon": payload.lon,
        "created_at": now,
        "updated_at": now,
    }
    await db["shares"].insert_one(doc)
    return ShareSession(share_id=share_id, url=f"/share/{share_id}")


async def update_share_location(db: Any, share_id: str, payload: UpdateShareInput) -> None:
    now = datetime.now(timezone.utc)
    result = await db["shares"].update_one(
        {"share_id": share_id},
        {"$set": {"lat": payload.lat, "lon": payload.lon, "updated_at": now}},
    )
    if getattr(result, "matched_count", 0) == 0:
        raise ApiError(404, "SHARE_NOT_FOUND", "Live share session not found or expired.")


async def get_share_location(db: Any, share_id: str) -> ShareLocation:
    doc = await db["shares"].find_one({"share_id": share_id})
    if doc is None:
        raise ApiError(404, "SHARE_NOT_FOUND", "Live share session not found or expired.")
    return ShareLocation(
        lat=float(doc["lat"]),
        lon=float(doc["lon"]),
        updated_at=_iso_utc(doc["updated_at"]),
    )


@router.post("/share", response_model=ShareSession, status_code=201)
async def post_share(payload: CreateShareInput) -> ShareSession:
    return await create_share_session(get_database(), payload)


@router.put("/share/{share_id}", status_code=204)
async def put_share(
    payload: UpdateShareInput,
    share_id: str = PathParam(..., min_length=1, max_length=128),
) -> Response:
    await update_share_location(get_database(), share_id, payload)
    return Response(status_code=204)


@router.get("/share/{share_id}", response_model=ShareLocation)
async def get_share(
    share_id: str = PathParam(..., min_length=1, max_length=128),
) -> ShareLocation:
    return await get_share_location(get_database(), share_id)
