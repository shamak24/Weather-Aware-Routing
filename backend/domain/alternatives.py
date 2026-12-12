from __future__ import annotations

import math
from collections.abc import Sequence

from .geo import cumulative_miles, haversine_mi
from .sampling import position_at_mile
from .types import LatLon

Box = tuple[LatLon, LatLon]

AVOID_AT = (0.3, 0.5, 0.7)
MI_PER_DEG_LAT = 69.0

DEFAULT_OFFSETS = (0.15, -0.15, 0.3, -0.3)


def avoid_boxes(
    routes: Sequence[Sequence[LatLon]],
    origin: LatLon,
    destination: LatLon,
    half_size_mi: float,
    at: Sequence[float] = AVOID_AT,
) -> list[Box]:
    boxes: list[Box] = []
    for route in routes:
        cum = cumulative_miles(route)
        for f in at:
            lat, lon = position_at_mile(route, cum, cum[-1] * f)
            clearance = min(haversine_mi((lat, lon), origin), haversine_mi((lat, lon), destination))
            half = min(half_size_mi, clearance * 0.5)
            if half < 1.0:
                continue
            dlat = half / MI_PER_DEG_LAT
            dlon = dlat / max(math.cos(math.radians(lat)), 0.2)
            boxes.append(((lat - dlat, lon - dlon), (lat + dlat, lon + dlon)))
    return boxes


OVERLAP_TOLERANCE_MI = 1.0
DUPLICATE_OVERLAP = 0.85
_SAMPLE_EVERY_MI = 2.0
_CELL_DEG = 0.02


def via_points(
    origin: LatLon, destination: LatLon, offsets: Sequence[float] = DEFAULT_OFFSETS
) -> list[LatLon]:
    mid_lat = (origin[0] + destination[0]) / 2
    mid_lon = (origin[1] + destination[1]) / 2
    k = math.cos(math.radians(mid_lat))
    dx = (destination[1] - origin[1]) * k
    dy = destination[0] - origin[0]
    length = math.hypot(dx, dy)
    if length == 0:
        return []
    nx, ny = -dy / length, dx / length
    return [(mid_lat + ny * length * f, mid_lon + nx * length * f / k) for f in offsets]


def _resample(polyline: Sequence[LatLon], every_mi: float) -> list[LatLon]:
    cum = cumulative_miles(polyline)
    total = cum[-1]
    n = max(1, int(total / every_mi))
    return [position_at_mile(polyline, cum, total * i / n) for i in range(n + 1)]


def _cell(point: LatLon) -> tuple[int, int]:
    return (math.floor(point[0] / _CELL_DEG), math.floor(point[1] / _CELL_DEG))


def overlap_fraction(
    candidate: Sequence[LatLon],
    existing: Sequence[LatLon],
    tolerance_mi: float = OVERLAP_TOLERANCE_MI,
) -> float:
    grid: dict[tuple[int, int], list[LatLon]] = {}
    for p in _resample(existing, tolerance_mi / 2):
        grid.setdefault(_cell(p), []).append(p)

    reach_lat = math.ceil(tolerance_mi / 69.0 / _CELL_DEG)
    samples = _resample(candidate, _SAMPLE_EVERY_MI)
    near = 0
    for s in samples:
        reach_lon = math.ceil(reach_lat / max(math.cos(math.radians(s[0])), 0.1))
        ci, cj = _cell(s)
        if any(
            haversine_mi(s, p) <= tolerance_mi
            for di in range(-reach_lat, reach_lat + 1)
            for dj in range(-reach_lon, reach_lon + 1)
            for p in grid.get((ci + di, cj + dj), ())
        ):
            near += 1
    return near / len(samples)


def is_duplicate(
    candidate: Sequence[LatLon],
    existing_routes: Sequence[Sequence[LatLon]],
    threshold: float = DUPLICATE_OVERLAP,
) -> bool:
    return any(overlap_fraction(candidate, r) >= threshold for r in existing_routes)
