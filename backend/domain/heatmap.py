"""Grid of forecast points covering the trip corridor, for the weather heatmap.

The grid is regular in latitude/longitude and keeps only points within
``buffer_mi`` of at least one route. Spacing grows with the corridor's size so
the point count stays under ``max_points``: every point costs one weather
lookup, and free forecast quotas count each location separately.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass

from .geo import cumulative_miles, haversine_mi
from .sampling import position_at_mile
from .types import LatLon

MI_PER_DEG_LAT = 69.0


@dataclass(frozen=True, slots=True)
class CorridorGrid:
    points: list[LatLon]
    spacing_mi: float
    cell_lat_deg: float
    cell_lon_deg: float


def _resample(path: Sequence[LatLon], every_mi: float) -> list[LatLon]:
    cum = cumulative_miles(path)
    n = max(1, math.ceil(cum[-1] / every_mi))
    return [position_at_mile(path, cum, cum[-1] * i / n) for i in range(n + 1)]


class _NearIndex:
    """Answers "is this point within r miles of any route?" using a coarse grid hash."""

    def __init__(self, paths: Sequence[Sequence[LatLon]], radius_mi: float):
        self.r = radius_mi
        self.cell = radius_mi / MI_PER_DEG_LAT
        self.buckets: dict[tuple[int, int], list[LatLon]] = {}
        for path in paths:
            for p in _resample(path, radius_mi / 4):
                self.buckets.setdefault(self._key(p), []).append(p)

    def _key(self, p: LatLon) -> tuple[int, int]:
        return (math.floor(p[0] / self.cell), math.floor(p[1] / self.cell))

    def near(self, p: LatLon) -> bool:
        ci, cj = self._key(p)
        lon_reach = math.ceil(1 / max(math.cos(math.radians(p[0])), 0.2))
        return any(
            haversine_mi(p, q) <= self.r
            for di in (-1, 0, 1)
            for dj in range(-lon_reach, lon_reach + 1)
            for q in self.buckets.get((ci + di, cj + dj), ())
        )


def _grid(
    paths, index: _NearIndex, spacing_mi: float, buffer_mi: float
) -> tuple[list[LatLon], float, float]:
    lats = [p[0] for path in paths for p in path]
    lons = [p[1] for path in paths for p in path]
    pad_lat = buffer_mi / MI_PER_DEG_LAT
    mid_lat = (min(lats) + max(lats)) / 2
    k = max(math.cos(math.radians(mid_lat)), 0.2)
    pad_lon = pad_lat / k
    dlat = spacing_mi / MI_PER_DEG_LAT
    dlon = dlat / k
    # Anchor the lattice to whole multiples so nearby trips share points (and cache entries).
    lat = math.floor((min(lats) - pad_lat) / dlat) * dlat
    points = []
    while lat <= max(lats) + pad_lat:
        lon = math.floor((min(lons) - pad_lon) / dlon) * dlon
        while lon <= max(lons) + pad_lon:
            if index.near((lat, lon)):
                points.append((round(lat, 4), round(lon, 4)))
            lon += dlon
        lat += dlat
    return points, dlat, dlon


def corridor_grid(
    paths: Sequence[Sequence[LatLon]],
    buffer_mi: float = 30.0,
    max_points: int = 350,
    min_spacing_mi: float = 6.0,
) -> CorridorGrid:
    if not paths or any(len(p) < 2 for p in paths):
        raise ValueError("each path needs at least two points")
    index = _NearIndex(paths, buffer_mi)
    total_mi = sum(cumulative_miles(p)[-1] for p in paths)
    # Area ≈ corridor length × width; pick spacing so area / spacing² ≈ max_points.
    spacing = max(min_spacing_mi, math.sqrt(total_mi * 2 * buffer_mi / max_points))
    while True:
        points, dlat, dlon = _grid(paths, index, spacing, buffer_mi)
        if len(points) <= max_points:
            return CorridorGrid(points, spacing, cell_lat_deg=dlat, cell_lon_deg=dlon)
        spacing *= 1.15
