from __future__ import annotations

import math
from collections.abc import Sequence

from .types import LatLon

EARTH_RADIUS_MI = 3958.7613


def haversine_mi(a: LatLon, b: LatLon) -> float:
    lat1, lon1 = map(math.radians, a)
    lat2, lon2 = map(math.radians, b)
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * EARTH_RADIUS_MI * math.asin(min(1.0, math.sqrt(h)))


def cumulative_miles(polyline: Sequence[LatLon]) -> list[float]:
    totals = [0.0]
    for prev, cur in zip(polyline, polyline[1:], strict=False):
        totals.append(totals[-1] + haversine_mi(prev, cur))
    return totals


def lerp_point(a: LatLon, b: LatLon, t: float) -> LatLon:
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


def _radial_thin(polyline: Sequence[LatLon], tolerance_deg: float) -> list[LatLon]:
    tol_sq = tolerance_deg**2
    kept = [polyline[0]]
    for p in polyline[1:-1]:
        last = kept[-1]
        if (p[0] - last[0]) ** 2 + (p[1] - last[1]) ** 2 > tol_sq:
            kept.append(p)
    kept.append(polyline[-1])
    return kept


def simplify(polyline: Sequence[LatLon], tolerance_deg: float) -> list[LatLon]:
    if len(polyline) < 3:
        return list(polyline)
    polyline = _radial_thin(polyline, tolerance_deg)
    n = len(polyline)
    if n < 3:
        return list(polyline)
    keep = [False] * n
    keep[0] = keep[-1] = True
    tol_sq = tolerance_deg**2
    stack = [(0, n - 1)]
    while stack:
        lo, hi = stack.pop()
        ay, ax = polyline[lo]
        by, bx = polyline[hi]
        dx, dy = bx - ax, by - ay
        seg_sq = dx * dx + dy * dy
        best, best_i = -1.0, -1
        for i in range(lo + 1, hi):
            py, px = polyline[i]
            ex, ey = px - ax, py - ay
            if seg_sq:
                t = (ex * dx + ey * dy) / seg_sq
                t = 0.0 if t < 0 else 1.0 if t > 1 else t
                ex -= t * dx
                ey -= t * dy
            d = ex * ex + ey * ey
            if d > best:
                best, best_i = d, i
        if best > tol_sq:
            keep[best_i] = True
            stack.extend(((lo, best_i), (best_i, hi)))
    return [p for p, k in zip(polyline, keep, strict=True) if k]
