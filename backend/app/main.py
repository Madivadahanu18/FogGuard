"""FastAPI application entrypoint, CORS, global error handling, and lifespan."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pymongo.errors import PyMongoError
from starlette.types import ASGIApp, Receive, Scope, Send

from app.config import get_settings
from app.core.errors import (
    ApiError,
    api_error_handler,
    error_payload,
    http_exception_handler,
    unhandled_exception_handler,
    validation_exception_handler,
)
from app.db import classify_mongo_error, close_mongo_client, init_database, mark_db_unavailable
from app.routers.admin import router as admin_router
from app.routers.health import router as health_router
from app.routers.pois import router as pois_router
from app.routers.reports import router as reports_router
from app.routers.route import router as route_router
from app.routers.share import router as share_router
from app.routers.telemetry import router as telemetry_router
from app.routers.weather import router as weather_router

logger = logging.getLogger("fogguard.api")


class InnerExceptionMiddleware:
    """Catch DB/unhandled exceptions inside CORSMiddleware so CORS headers survive 5xx errors."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        response_started = False

        async def guarded_send(message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, receive, guarded_send)
        except PyMongoError as exc:
            mark_db_unavailable()
            logger.warning("Database query failed: %s", classify_mongo_error(exc))
            if response_started:
                raise
            response = JSONResponse(
                status_code=503,
                content=error_payload(
                    "DB_UNAVAILABLE",
                    "Database temporarily unavailable. Check MongoDB Atlas connectivity.",
                ),
            )
            await response(scope, receive, send)
        except Exception as exc:
            logger.error("Unhandled request error (%s)", type(exc).__name__)
            if response_started:
                raise
            response = await unhandled_exception_handler(Request(scope, receive), exc)
            await response(scope, receive, send)


def configure_logging(level: str) -> None:
    logging.basicConfig(
        level=getattr(logging, level.upper(), logging.INFO),
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
    )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    configure_logging(settings.LOG_LEVEL)
    await init_database()
    try:
        yield
    finally:
        await close_mongo_client()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="FogGuard API",
        version=settings.APP_VERSION,
        lifespan=lifespan,
    )

    app.add_middleware(InnerExceptionMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.add_exception_handler(ApiError, api_error_handler)
    app.add_exception_handler(HTTPException, http_exception_handler)
    app.add_exception_handler(RequestValidationError, validation_exception_handler)
    app.add_exception_handler(Exception, unhandled_exception_handler)

    app.include_router(admin_router)
    app.include_router(health_router)
    app.include_router(pois_router)
    app.include_router(reports_router)
    app.include_router(route_router)
    app.include_router(share_router)
    app.include_router(telemetry_router)
    app.include_router(weather_router)
    return app


app = create_app()
