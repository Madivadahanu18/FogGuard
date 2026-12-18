"""Moderation and source-health admin router."""

from __future__ import annotations

import hmac
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Header, Path as PathParam

from app.config import get_settings
from app.core.errors import ApiError
from app.db import get_database
from app.models.schemas import AdminStats, Report, SourceHealthItem, SourceHealthStatus
from app.routers.reports import _doc_to_report

router = APIRouter(prefix="/api/admin", tags=["admin"])

TRACKED_SOURCES = ("open-meteo", "osrm", "overpass", "nominatim")


def _require_admin_key(x_admin_key: str | None) -> None:
    expected_secret = get_settings().ADMIN_KEY
    if expected_secret is None:
        return
    expected = expected_secret.get_secret_value().strip()
    if not expected:
        return
    if not x_admin_key or not hmac.compare_digest(x_admin_key.strip(), expected):
        raise ApiError(401, "INVALID_ADMIN_KEY", "Valid X-Admin-Key header is required.")


@router.get("/stats", response_model=AdminStats)
async def get_admin_stats() -> AdminStats:
    """Return 24-hour moderation metrics without exposing PII."""
    db = get_database()
    since = datetime.now(timezone.utc) - timedelta(hours=24)
    cursor = db["reports"].find({"created_at": {"$gte": since}})
    docs = await cursor.to_list(length=2000)

    by_type: dict[str, int] = {}
    confirmed = 0
    dismissed = 0
    active_fog = 0

    for doc in docs:
        rtype = str(doc.get("type", "unknown"))
        by_type[rtype] = by_type.get(rtype, 0) + 1
        status = doc.get("status", "unconfirmed")
        if status == "confirmed" or doc.get("confirmed"):
            confirmed += 1
        if status == "dismissed" or doc.get("dismissed"):
            dismissed += 1
        elif rtype == "fog":
            active_fog += 1

    return AdminStats(
        reports_24h=len(docs),
        confirmed=confirmed,
        dismissed=dismissed,
        active_fog_segments=active_fog,
        reports_by_type=by_type,
    )


@router.get("/sources-health", response_model=list[SourceHealthItem])
async def get_sources_health() -> list[SourceHealthItem]:
    """Return upstream API and cache health status items."""
    db = get_database()
    cursor = db["source_health"].find({})
    docs = await cursor.to_list(length=50)
    by_name: dict[str, dict[str, Any]] = {str(d["source"]): d for d in docs if "source" in d}

    items: list[SourceHealthItem] = []
    for name in TRACKED_SOURCES:
        doc = by_name.get(name)
        if doc is None:
            items.append(SourceHealthItem(name=name, status="healthy", last_success_at=None))
            continue
        raw_status = str(doc.get("status", "healthy")).lower()
        mapped: SourceHealthStatus
        if raw_status in ("ok", "healthy"):
            mapped = "healthy"
        elif raw_status == "degraded":
            mapped = "degraded"
        else:
            mapped = "down"
        items.append(
            SourceHealthItem(
                name=name,
                status=mapped,
                last_success_at=doc.get("last_success_at"),
            )
        )
    return items


@router.post("/reports/{report_id}/verify", response_model=Report)
async def verify_report(
    report_id: str = PathParam(..., min_length=1, max_length=128),
    x_admin_key: str | None = Header(default=None),
) -> Report:
    """Admin-verify a report when ADMIN_KEY is unset or X-Admin-Key matches."""
    _require_admin_key(x_admin_key)
    db = get_database()
    result = await db["reports"].update_one(
        {"id": report_id},
        {"$set": {"verified": True, "status": "confirmed", "dismissed": False}},
    )
    if getattr(result, "matched_count", 0) == 0:
        raise ApiError(404, "REPORT_NOT_FOUND", "Report not found.")
    updated = await db["reports"].find_one({"id": report_id})
    assert updated is not None
    return _doc_to_report(updated)


@router.post("/reports/{report_id}/dismiss", response_model=Report)
async def dismiss_report(
    report_id: str = PathParam(..., min_length=1, max_length=128),
    x_admin_key: str | None = Header(default=None),
) -> Report:
    """Admin-dismiss a report when ADMIN_KEY is unset or X-Admin-Key matches."""
    _require_admin_key(x_admin_key)
    db = get_database()
    result = await db["reports"].update_one(
        {"id": report_id},
        {"$set": {"dismissed": True, "status": "dismissed"}},
    )
    if getattr(result, "matched_count", 0) == 0:
        raise ApiError(404, "REPORT_NOT_FOUND", "Report not found.")
    updated = await db["reports"].find_one({"id": report_id})
    assert updated is not None
    return _doc_to_report(updated)
