"""Pydantic v2 request/response models matching docs/FRONTEND_SPEC.md exactly."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.fog import FogLevel

ConfidenceLevel = Literal["high", "medium", "low"]
PoiType = Literal["hospital", "clinic", "fuel", "rest_area", "services", "police"]
ReportCategory = Literal["fog", "accident", "stopped_vehicle", "obstacle", "animal"]
ReportStatus = Literal["unconfirmed", "confirmed", "dismissed"]
SourceHealthStatus = Literal["healthy", "degraded", "down"]


class LatLon(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)


class GeocodeResult(BaseModel):
    name: str
    lat: float
    lon: float
    country_code: str


class RouteRequest(BaseModel):
    from_: LatLon = Field(..., alias="from")
    to: LatLon

    model_config = ConfigDict(populate_by_name=True)


class RouteSummary(BaseModel):
    route_id: str
    from_: LatLon = Field(..., alias="from")
    to: LatLon
    country_code: str | None = None
    distance_km: float | None = None
    duration_min: float | None = None
    geometry: list[list[float]] | None = None

    model_config = ConfigDict(populate_by_name=True)


class Segment(BaseModel):
    segment_id: str
    index: int
    start_km: float | None = None
    end_km: float | None = None
    visibility_m: float | None = None
    level: FogLevel
    advisory_speed_kmh: int | None = None
    confidence: ConfidenceLevel
    sources: list[str]
    updated_at: str
    coordinates: list[list[float]]


class Poi(BaseModel):
    id: str
    name: str
    type: PoiType
    lat: float
    lon: float
    off_road: bool
    verified: bool
    trauma_capable: bool | None = None
    phone: str | None = None
    distance_km: float | None = None
    km_marker: float | None = None
    address: str | None = None


class EmergencyNumbers(BaseModel):
    general: str
    police: str
    ambulance: str
    fire: str
    highway_helpline: str | None = None


class WeatherHourlyPoint(BaseModel):
    time: str
    visibility_m: float | None = None
    weather_code: int


class Weather(BaseModel):
    lat: float
    lon: float
    observed_at: str
    temperature_c: float
    relative_humidity: float
    dew_point_c: float
    wind_speed_kmh: float
    weather_code: int
    weather_text: str
    is_day: bool
    visibility_m: float | None = None
    fog_level: FogLevel
    fog_likely: bool
    hourly: list[WeatherHourlyPoint]
    source: str
    fetched_at: str
    stale: bool


class CreateReportInput(BaseModel):
    device_id: str = Field(..., min_length=1, max_length=128)
    type: ReportCategory
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)
    visibility_class: FogLevel | None = None
    note: str | None = Field(default=None, max_length=280)

    @field_validator("device_id")
    @classmethod
    def strip_device_id(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("device_id must not be blank")
        return cleaned

    @field_validator("note")
    @classmethod
    def strip_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class Report(BaseModel):
    id: str
    device_id: str
    type: str
    lat: float
    lon: float
    visibility_class: FogLevel | None = None
    note: str | None = None
    confirmations: int = 0
    status: ReportStatus = "unconfirmed"
    confirmed: bool | None = None
    verified: bool | None = None
    dismissed: bool | None = None
    km_marker: float | None = None
    created_at: str
    expires_at: str | None = None


class ConfirmReportInput(BaseModel):
    device_id: str = Field(..., min_length=1, max_length=128)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lon: float | None = Field(default=None, ge=-180, le=180)


class TelemetryInput(BaseModel):
    device_id: str = Field(..., min_length=1, max_length=128)
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)
    speed_kmh: float = Field(..., ge=0, le=300)
    heading: float = Field(..., ge=0, le=360)


class StoppedTraffic(BaseModel):
    id: str
    route_id: str
    lat: float
    lon: float
    distance_along_km: float | None = None
    km_marker: float | None = None
    confidence: Literal["medium", "high"] | None = None
    severity: str | None = None
    detected_at: str


class CreateShareInput(BaseModel):
    device_id: str = Field(..., min_length=1, max_length=128)
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)


class ShareSession(BaseModel):
    share_id: str
    url: str


class UpdateShareInput(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)


class ShareLocation(BaseModel):
    lat: float
    lon: float
    updated_at: str


class AdminStats(BaseModel):
    reports_24h: int
    confirmed: int
    dismissed: int
    active_fog_segments: int
    reports_by_type: dict[str, int] = Field(default_factory=dict)

    model_config = ConfigDict(extra="allow")


class SourceHealthItem(BaseModel):
    name: str
    status: SourceHealthStatus
    last_success_at: str | None = None
    detail: str | None = None


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    db: Literal["ok", "down"]
    db_name: str
    version: str
    time: str
