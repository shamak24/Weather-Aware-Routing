"""Small geodesy helpers. Accurate to well under 0.5% for road-scale distances."""

from __future__ import annotations

import math
from collections.abc import Sequence

from .types import LatLon

EARTH_RADIUS_MI = 3958.7613


def haversine_mi(a: LatLon, b: LatLon) -> float:
    """Great-circle distance in miles between two (lat, lon) points."""
    lat1, lon1 = map(math.radians, a)
    lat2, lon2 = map(math.radians, b)
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * EARTH_RADIUS_MI * math.asin(min(1.0, math.sqrt(h)))


def cumulative_miles(polyline: Sequence[LatLon]) -> list[float]:
    """Distance from the start of the polyline to each of its vertices."""
    totals = [0.0]
    for prev, cur in zip(polyline, polyline[1:], strict=False):
        totals.append(totals[-1] + haversine_mi(prev, cur))
    return totals


def lerp_point(a: LatLon, b: LatLon, t: float) -> LatLon:
    """Linear interpolation between two nearby points (fine for road segments)."""
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


def _offset_sq(p: LatLon, a: LatLon, b: LatLon) -> float:
    """Squared distance (in degrees²) from p to segment ab; small-area planar approximation."""
    ax, ay, bx, by, px, py = a[1], a[0], b[1], b[0], p[1], p[0]
    dx, dy = bx - ax, by - ay
    if dx == 0 and dy == 0:
        return (px - ax) ** 2 + (py - ay) ** 2
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2


def simplify(polyline: Sequence[LatLon], tolerance_deg: float) -> list[LatLon]:
    """Ramer–Douglas–Peucker simplification for display (iterative, keeps endpoints)."""
    n = len(polyline)
    if n < 3:
        return list(polyline)
    keep = [False] * n
    keep[0] = keep[-1] = True
    tol_sq = tolerance_deg**2
    stack = [(0, n - 1)]
    while stack:
        lo, hi = stack.pop()
        best, best_i = -1.0, -1
        for i in range(lo + 1, hi):
            d = _offset_sq(polyline[i], polyline[lo], polyline[hi])
            if d > best:
                best, best_i = d, i
        if best > tol_sq:
            keep[best_i] = True
            stack.extend(((lo, best_i), (best_i, hi)))
    return [p for p, k in zip(polyline, keep, strict=True) if k]
