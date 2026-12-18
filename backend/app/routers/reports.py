"""Driver hazard reports router (create, bounding-box query, and peer confirmation)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, Path as PathParam, Query
from pymongo.errors import DuplicateKeyError

from app.core.errors import ApiError
from app.core.geo import geojson_point, haversine_km
from app.db import get_database
from app.models.schemas import ConfirmReportInput, CreateReportInput, Report

router = APIRouter(prefix="/api", tags=["reports"])

RATE_LIMIT_MAX_REPORTS = 5
RATE_LIMIT_WINDOW_MINUTES = 10
REPORT_TTL_MINUTES = 30
CONFIRM_MAX_DISTANCE_KM = 1.0
CONFIRMED_THRESHOLD = 2


def _iso_utc(dt: Any) -> str:
    if isinstance(dt, datetime):
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.isoformat()
    return str(dt)


def _doc_to_report(doc: dict[str, Any]) -> Report:
    status = doc.get("status", "unconfirmed")
    confirmations = int(doc.get("confirmations", 0))
    return Report(
        id=str(doc["id"]),
        device_id=str(doc["device_id"]),
        type=str(doc["type"]),
        lat=float(doc["lat"]),
        lon=float(doc["lon"]),
        visibility_class=doc.get("visibility_class"),
        note=doc.get("note"),
        confirmations=confirmations,
        status=status,
        confirmed=status == "confirmed" or confirmations >= CONFIRMED_THRESHOLD,
        verified=bool(doc.get("verified", False)),
        dismissed=status == "dismissed" or bool(doc.get("dismissed", False)),
        km_marker=doc.get("km_marker"),
        created_at=_iso_utc(doc["created_at"]),
        expires_at=_iso_utc(doc["expires_at"]) if doc.get("expires_at") is not None else None,
    )


async def create_report_record(db: Any, payload: CreateReportInput) -> Report:
    now = datetime.now(timezone.utc)
    window_start = now - timedelta(minutes=RATE_LIMIT_WINDOW_MINUTES)
    recent_count = await db["reports"].count_documents(
        {"device_id": payload.device_id, "created_at": {"$gte": window_start}}
    )
    if recent_count >= RATE_LIMIT_MAX_REPORTS:
        raise ApiError(
            429,
            "RATE_LIMITED",
            f"Rate limit exceeded: max {RATE_LIMIT_MAX_REPORTS} reports per {RATE_LIMIT_WINDOW_MINUTES} minutes per device.",
        )

    expires_at = now + timedelta(minutes=REPORT_TTL_MINUTES)
    doc = {
        "id": str(uuid4()),
        "device_id": payload.device_id,
        "type": payload.type,
        "lat": payload.lat,
        "lon": payload.lon,
        "location": geojson_point(payload.lat, payload.lon),
        "visibility_class": payload.visibility_class,
        "note": payload.note,
        "confirmations": 0,
        "status": "unconfirmed",
        "verified": False,
        "dismissed": False,
        "created_at": now,
        "expires_at": expires_at,
    }
    await db["reports"].insert_one(doc)
    return _doc_to_report(doc)


async def list_reports_in_box(
    db: Any, min_lat: float, min_lon: float, max_lat: float, max_lon: float
) -> list[Report]:
    if min_lat > max_lat or min_lon > max_lon:
        raise ApiError(422, "INVALID_BOUNDS", "min_lat/min_lon must be <= max_lat/max_lon.")

    now = datetime.now(timezone.utc)
    cursor = db["reports"].find(
        {
            "location": {"$geoWithin": {"$box": [[min_lon, min_lat], [max_lon, max_lat]]}},
            "status": {"$ne": "dismissed"},
            "dismissed": {"$ne": True},
            "expires_at": {"$gt": now},
        }
    )
    docs = await cursor.to_list(length=500)
    docs.sort(key=lambda d: d.get("created_at", now), reverse=True)
    return [_doc_to_report(doc) for doc in docs]


async def confirm_report_record(db: Any, report_id: str, payload: ConfirmReportInput) -> Report:
    if (payload.lat is None) != (payload.lon is None):
        raise ApiError(422, "INVALID_COORDINATES", "Both lat and lon must be provided together.")

    report_doc = await db["reports"].find_one({"id": report_id})
    if report_doc is None:
        raise ApiError(404, "REPORT_NOT_FOUND", "Report not found or already expired.")

    if report_doc.get("status") == "dismissed" or report_doc.get("dismissed"):
        raise ApiError(400, "REPORT_DISMISSED", "Cannot confirm a dismissed report.")

    if report_doc["device_id"] == payload.device_id:
        raise ApiError(403, "SELF_CONFIRMATION_FORBIDDEN", "Creator device cannot confirm its own report.")

    if payload.lat is not None and payload.lon is not None:
        dist_km = haversine_km(
            payload.lat, payload.lon, float(report_doc["lat"]), float(report_doc["lon"])
        )
        if dist_km > CONFIRM_MAX_DISTANCE_KM:
            raise ApiError(
                403,
                "TOO_FAR_TO_CONFIRM",
                f"Must be within {CONFIRM_MAX_DISTANCE_KM:.1f} km of the hazard to confirm ({dist_km:.2f} km away).",
            )

    now = datetime.now(timezone.utc)
    try:
        await db["report_confirmations"].insert_one(
            {
                "report_id": report_id,
                "device_id": payload.device_id,
                "lat": payload.lat,
                "lon": payload.lon,
                "created_at": now,
            }
        )
    except DuplicateKeyError as exc:
        raise ApiError(
            409,
            "DUPLICATE_CONFIRMATION",
            "This device has already confirmed the report.",
        ) from exc

    confirmations_count = await db["report_confirmations"].count_documents({"report_id": report_id})
    updates: dict[str, Any] = {"confirmations": confirmations_count}

    if confirmations_count >= CONFIRMED_THRESHOLD:
        current_expiry = report_doc.get("expires_at")
        if isinstance(current_expiry, datetime) and current_expiry.tzinfo is None:
            current_expiry = current_expiry.replace(tzinfo=timezone.utc)
        base_expiry = (
            current_expiry
            if isinstance(current_expiry, datetime) and current_expiry > now
            else now
        )
        updates["status"] = "confirmed"
        updates["expires_at"] = base_expiry + timedelta(minutes=REPORT_TTL_MINUTES)

    await db["reports"].update_one({"id": report_id}, {"$set": updates})
    updated = await db["reports"].find_one({"id": report_id})
    assert updated is not None
    return _doc_to_report(updated)


@router.post("/reports", response_model=Report, status_code=201)
async def create_report(payload: CreateReportInput) -> Report:
    return await create_report_record(get_database(), payload)


@router.get("/reports", response_model=list[Report])
async def get_reports(
    min_lat: float = Query(..., ge=-90, le=90),
    min_lon: float = Query(..., ge=-180, le=180),
    max_lat: float = Query(..., ge=-90, le=90),
    max_lon: float = Query(..., ge=-180, le=180),
) -> list[Report]:
    return await list_reports_in_box(get_database(), min_lat, min_lon, max_lat, max_lon)


@router.post("/reports/{report_id}/confirm", response_model=Report)
async def confirm_report(
    payload: ConfirmReportInput,
    report_id: str = PathParam(..., min_length=1, max_length=128),
) -> Report:
    return await confirm_report_record(get_database(), report_id, payload)
