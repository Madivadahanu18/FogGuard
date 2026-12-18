"""Application configuration loaded from Backend/.env without exposing secrets."""

from __future__ import annotations

import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Any

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]
ENV_FILE_PATH = BACKEND_DIR / ".env"


class Settings(BaseSettings):
    """Typed runtime settings loaded from Backend/.env and process environment."""

    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE_PATH),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=True,
    )

    MONGODB_URI: SecretStr = Field(..., min_length=1)
    MONGODB_DB: str = "fogguard"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"
    NOMINATIM_USER_AGENT: str = "FogGuard/1.0 (WinterHacks 2026; road-safety PWA)"
    ADMIN_KEY: SecretStr | None = None
    LOG_LEVEL: str = "INFO"
    APP_VERSION: str = "0.1.0"

    @field_validator("MONGODB_URI")
    @classmethod
    def validate_mongodb_uri(cls, value: SecretStr) -> SecretStr:
        raw = value.get_secret_value().strip()
        if not raw:
            raise ValueError("MONGODB_URI must be set and non-empty in Backend/.env")
        return SecretStr(raw)

    @property
    def cors_origins_list(self) -> list[str]:
        raw = self.CORS_ORIGINS.strip()
        if not raw:
            return []
        if raw.startswith("["):
            parsed: Any = json.loads(raw)
            if isinstance(parsed, list):
                return [str(item).strip() for item in parsed if str(item).strip()]
        return [part.strip() for part in raw.split(",") if part.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Load and validate application settings once per process."""
    try:
        return Settings()
    except Exception as exc:
        if not ENV_FILE_PATH.exists() and not os.getenv("MONGODB_URI"):
            raise RuntimeError(
                f"Missing configuration: Backend/.env not found at {ENV_FILE_PATH} and MONGODB_URI is unset."
            ) from exc
        raise RuntimeError(
            "Invalid or missing required configuration in Backend/.env (verify MONGODB_URI is set)."
        ) from exc
