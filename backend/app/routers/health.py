"""Health check router."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter

from app.config import get_settings
from app.db import ping_database
from app.models.schemas import HealthResponse

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health", response_model=HealthResponse)
async def health_check() -> HealthResponse:
    """Report service liveness and MongoDB connectivity without exposing host or URI."""
    settings = get_settings()
    db_ok = await ping_database()
    return HealthResponse(
        status="ok" if db_ok else "degraded",
        db="ok" if db_ok else "down",
        db_name=settings.MONGODB_DB,
        version=settings.APP_VERSION,
        time=datetime.now(timezone.utc).isoformat(),
    )
