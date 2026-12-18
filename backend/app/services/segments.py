"""Route segmentation (~2 km) service."""

from __future__ import annotations

from typing import Any

from app.core.geo import haversine_km

DEFAULT_SEGMENT_LENGTH_KM = 2.0


def _interpolate_point(a: list[float], b: list[float], t: float) -> list[float]:
    return [round(a[0] + (b[0] - a[0]) * t, 6), round(a[1] + (b[1] - a[1]) * t, 6)]


def split_polyline_into_segments(
    route_id: str,
    geometry: list[list[float]],
    segment_length_km: float = DEFAULT_SEGMENT_LENGTH_KM,
) -> list[dict[str, Any]]:
    """Split a [lat, lon] route polyline into contiguous ~segment_length_km chunks."""
    if len(geometry) < 2 or segment_length_km <= 0:
        return []

    segments: list[dict[str, Any]] = []
    current_coords: list[list[float]] = [list(geometry[0])]
    segment_acc_km = 0.0
    total_km = 0.0
    seg_start_km = 0.0

    for i in range(len(geometry) - 1):
        p1 = list(geometry[i])
        p2 = list(geometry[i + 1])
        edge_remaining = haversine_km(p1[0], p1[1], p2[0], p2[1])
        edge_cursor = p1

        while edge_remaining > 1e-6 and segment_acc_km + edge_remaining >= segment_length_km:
            need = segment_length_km - segment_acc_km
            ratio = min(1.0, max(0.0, need / edge_remaining))
            cut_point = _interpolate_point(edge_cursor, p2, ratio)
            current_coords.append(cut_point)

            seg_end_km = round(total_km + need, 2)
            mid_idx = len(current_coords) // 2
            segments.append(
                {
                    "segment_id": f"{route_id}-seg-{len(segments)}",
                    "index": len(segments),
                    "start_km": round(seg_start_km, 2),
                    "end_km": seg_end_km,
                    "coordinates": current_coords,
                    "mid_lat": current_coords[mid_idx][0],
                    "mid_lon": current_coords[mid_idx][1],
                }
            )

            total_km += need
            seg_start_km = seg_end_km
            segment_acc_km = 0.0
            edge_remaining -= need
            edge_cursor = cut_point
            current_coords = [cut_point]

        if edge_remaining > 1e-6:
            current_coords.append(p2)
            segment_acc_km += edge_remaining
            total_km += edge_remaining

    if len(current_coords) >= 2 and segment_acc_km > 0.01:
        mid_idx = len(current_coords) // 2
        segments.append(
            {
                "segment_id": f"{route_id}-seg-{len(segments)}",
                "index": len(segments),
                "start_km": round(seg_start_km, 2),
                "end_km": round(total_km, 2),
                "coordinates": current_coords,
                "mid_lat": current_coords[mid_idx][0],
                "mid_lon": current_coords[mid_idx][1],
            }
        )

    return segments
