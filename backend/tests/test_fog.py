"""Tests verifying Backend/app/core/fog.py matches frontend thresholds exactly."""

import pytest

from app.core.fog import classify_fog_level, compute_advisory_speed_kmh


@pytest.mark.parametrize(
    ("visibility_m", "expected_level"),
    [
        (None, "no_data"),
        (0, "very_dense"),
        (49, "very_dense"),
        (50, "dense"),
        (199, "dense"),
        (200, "moderate"),
        (499, "moderate"),
        (500, "mist"),
        (999, "mist"),
        (1000, "none_reported"),
        (5000, "none_reported"),
    ],
)
def test_classify_fog_level_matches_frontend_thresholds(visibility_m, expected_level):
    assert classify_fog_level(visibility_m) == expected_level


@pytest.mark.parametrize(
    ("visibility_m", "expected_speed"),
    [
        (None, None),
        (0, 25),
        (49, 25),
        (50, 35),
        (99, 35),
        (100, 60),
        (199, 60),
        (200, 80),
        (499, 80),
        (500, None),
        (1200, None),
    ],
)
def test_compute_advisory_speed_kmh_matches_frontend_cases(visibility_m, expected_speed):
    assert compute_advisory_speed_kmh(visibility_m) == expected_speed
