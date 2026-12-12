from __future__ import annotations

import bisect
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from .geo import cumulative_miles, lerp_point
from .types import LatLon

ALLOWED_INTERVALS_MI = (10, 25, 50)
_MIN_TAIL_MI = 0.5


@dataclass(frozen=True, slots=True)
class CheckpointPosition:
    mile: float
    lat: float
    lon: float
    elapsed_s: float
    eta: datetime


def _validate_polyline(polyline: Sequence[LatLon]) -> list[float]:
    if len(polyline) < 2:
        raise ValueError("polyline needs at least two points")
    cum = cumulative_miles(polyline)
    if cum[-1] <= 0:
        raise ValueError("polyline has zero length")
    return cum


def _anchor_miles(
    cum: list[float], duration_s: float, time_anchors: Sequence[tuple[int, float]] | None
) -> tuple[list[float], list[float]]:
    last = len(cum) - 1
    anchors = {0: 0.0, last: float(duration_s)}
    for index, elapsed in time_anchors or ():
        if not 0 <= index <= last:
            raise ValueError(f"time anchor index {index} outside polyline")
        anchors[index] = float(elapsed)
    ordered = sorted(anchors.items())
    miles = [cum[i] for i, _ in ordered]
    seconds = [s for _, s in ordered]
    if any(b < a for a, b in zip(seconds, seconds[1:], strict=False)):
        raise ValueError("time anchors must not go backwards in time")
    return miles, seconds


def _interp(x: float, xs: list[float], ys: list[float]) -> float:
    i = bisect.bisect_right(xs, x) - 1
    i = max(0, min(i, len(xs) - 2))
    span = xs[i + 1] - xs[i]
    if span <= 0:
        return ys[i + 1]
    t = (x - xs[i]) / span
    return ys[i] + (ys[i + 1] - ys[i]) * t


def checkpoint_miles(total_mi: float, interval_mi: float) -> list[float]:
    if interval_mi <= 0:
        raise ValueError("interval_mi must be positive")
    miles = [0.0]
    m = interval_mi
    while m < total_mi - _MIN_TAIL_MI:
        miles.append(m)
        m += interval_mi
    miles.append(total_mi)
    return miles


def position_at_mile(polyline: Sequence[LatLon], cum: list[float], mile: float) -> LatLon:
    i = bisect.bisect_right(cum, mile) - 1
    i = max(0, min(i, len(cum) - 2))
    seg = cum[i + 1] - cum[i]
    t = 0.0 if seg <= 0 else (mile - cum[i]) / seg
    return lerp_point(polyline[i], polyline[i + 1], min(max(t, 0.0), 1.0))


def sub_path(
    polyline: Sequence[LatLon], cum: list[float], start_mi: float, end_mi: float
) -> list[LatLon]:
    lo = bisect.bisect_right(cum, start_mi)
    hi = bisect.bisect_left(cum, end_mi)
    inner = polyline[lo:hi]
    return [
        position_at_mile(polyline, cum, start_mi),
        *inner,
        position_at_mile(polyline, cum, end_mi),
    ]


def sample_checkpoints(
    polyline: Sequence[LatLon],
    interval_mi: float,
    departure: datetime,
    duration_s: float,
    time_anchors: Sequence[tuple[int, float]] | None = None,
) -> list[CheckpointPosition]:
    if departure.tzinfo is None:
        raise ValueError("departure must be timezone-aware")
    if duration_s < 0:
        raise ValueError("duration_s must be non-negative")

    cum = _validate_polyline(polyline)
    anchor_mi, anchor_s = _anchor_miles(cum, duration_s, time_anchors)

    checkpoints = []
    for mile in checkpoint_miles(cum[-1], interval_mi):
        lat, lon = position_at_mile(polyline, cum, mile)
        elapsed = _interp(mile, anchor_mi, anchor_s)
        checkpoints.append(
            CheckpointPosition(
                mile=mile,
                lat=lat,
                lon=lon,
                elapsed_s=elapsed,
                eta=departure + timedelta(seconds=elapsed),
            )
        )
    return checkpoints
