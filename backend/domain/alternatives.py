"""Geometry for producing extra route options when the routing API returns too few.

Routing APIs often return fewer alternatives than asked for (common on short
trips or where one highway dominates). We then route through a *via point*
pushed sideways from the midpoint of the trip, and discard any result that
mostly follows a route we already have.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

from .geo import cumulative_miles, haversine_mi
from .sampling import position_at_mile
from .types import LatLon

# Sideways offsets as a fraction of the straight-line trip length (+ left, − right).
DEFAULT_OFFSETS = (0.15, -0.15, 0.3, -0.3)
OVERLAP_TOLERANCE_MI = 1.0
DUPLICATE_OVERLAP = 0.85
_SAMPLE_EVERY_MI = 2.0
_CELL_DEG = 0.02


def via_points(
    origin: LatLon, destination: LatLon, offsets: Sequence[float] = DEFAULT_OFFSETS
) -> list[LatLon]:
    """Points perpendicular to the origin→destination line, through its midpoint."""
    mid_lat = (origin[0] + destination[0]) / 2
    mid_lon = (origin[1] + destination[1]) / 2
    k = math.cos(math.radians(mid_lat))  # local equirectangular scale for longitude
    dx = (destination[1] - origin[1]) * k
    dy = destination[0] - origin[0]
    length = math.hypot(dx, dy)
    if length == 0:
        return []
    # Unit normal (rotated 90° left) in projected space.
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
    """Share of ``candidate`` (by distance) that lies within ``tolerance_mi`` of ``existing``."""
    grid: dict[tuple[int, int], list[LatLon]] = {}
    for p in _resample(existing, tolerance_mi / 2):
        grid.setdefault(_cell(p), []).append(p)

    # How many grid cells the tolerance can span, in each axis.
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
