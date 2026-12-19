"""Core domain logic for fog classification and advisory speeds."""

from __future__ import annotations

from typing import Literal

FogLevel = Literal["very_dense", "dense", "moderate", "mist", "none_reported", "no_data"]
FogSourceType = Literal["forecast", "measured", "report"]

FORECAST_SOURCE_TYPE: FogSourceType = "forecast"


def is_fog_likely(
    weather_code: int | None,
    relative_humidity: float | None,
    temperature_c: float | None,
    dew_point_c: float | None,
) -> bool:
    """Return True when WMO fog codes (45/48) or near-saturation air indicate likely fog."""
    if weather_code in (45, 48):
        return True
    if (
        relative_humidity is not None
        and temperature_c is not None
        and dew_point_c is not None
        and relative_humidity >= 95
        and (temperature_c - dew_point_c) <= 1.0
    ):
        return True
    return False


def map_weather_code_text(weather_code: int | None) -> str:
    """Map WMO weather interpretation code to concise human-readable label."""
    if weather_code is None:
        return "Unknown"
    if weather_code == 0:
        return "Clear sky"
    if weather_code in (1, 2):
        return "Partly cloudy"
    if weather_code == 3:
        return "Overcast"
    if weather_code == 45:
        return "Fog"
    if weather_code == 48:
        return "Depositing rime fog"
    if 51 <= weather_code <= 55:
        return "Drizzle"
    if weather_code in (56, 57):
        return "Freezing drizzle"
    if 61 <= weather_code <= 65:
        return "Rain"
    if weather_code in (66, 67):
        return "Freezing rain"
    if weather_code in (71, 73, 75, 77):
        return "Snow"
    if 80 <= weather_code <= 82:
        return "Showers"
    if weather_code in (85, 86):
        return "Snow showers"
    if weather_code in (95, 96, 99):
        return "Thunderstorm"
    return f"Weather code {weather_code}"


def classify_fog_level(visibility_m: float | int | None) -> FogLevel:
    """Classify visibility in metres into IMD/WMO fog levels matching frontend rules."""
    if visibility_m is None:
        return "no_data"
    if visibility_m < 50:
        return "very_dense"
    if visibility_m < 200:
        return "dense"
    if visibility_m < 500:
        return "moderate"
    if visibility_m < 1000:
        return "mist"
    return "none_reported"


def compute_advisory_speed_kmh(visibility_m: float | int | None) -> int | None:
    """Return stopping-distance advisory speed (km/h) matching computeAdvisorySpeedKmh."""
    if visibility_m is None or visibility_m >= 500:
        return None
    if visibility_m < 50:
        return 25
    if visibility_m < 100:
        return 35
    if visibility_m < 200:
        return 60
    return 80
