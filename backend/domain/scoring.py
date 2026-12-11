"""Turn per-checkpoint risk levels into route-level mileage and average risk.

Each stretch of road between two consecutive checkpoints is assigned the
*worse* of its two endpoint levels. This is deliberately conservative: a
hazard detected at either end is assumed to apply to the whole stretch.

Average risk is the distance-weighted mean of the stretch scores
(Low 0 … No Travel 4).
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

from .types import RiskLevel


@dataclass(frozen=True, slots=True)
class RouteRiskSummary:
    distance_mi: float
    miles_by_level: dict[RiskLevel, float]
    avg_risk: float
    max_level: RiskLevel

    def miles(self, level: RiskLevel) -> float:
        return self.miles_by_level[level]


def summarize_route(checkpoints: Sequence[tuple[float, RiskLevel]]) -> RouteRiskSummary:
    """Summarize risk from ``(mile, level)`` pairs ordered by mile."""
    if not checkpoints:
        raise ValueError("at least one checkpoint is required")
    miles_seen = [m for m, _ in checkpoints]
    if any(b < a for a, b in zip(miles_seen, miles_seen[1:], strict=False)):
        raise ValueError("checkpoints must be ordered by mile")

    miles_by_level = dict.fromkeys(RiskLevel, 0.0)
    weighted = 0.0
    for (m0, l0), (m1, l1) in zip(checkpoints, checkpoints[1:], strict=False):
        level = max(l0, l1)
        length = m1 - m0
        miles_by_level[level] += length
        weighted += length * int(level)

    distance = checkpoints[-1][0] - checkpoints[0][0]
    max_level = max(level for _, level in checkpoints)
    # A single checkpoint (or zero-length route) has no stretches to weight.
    avg = weighted / distance if distance > 0 else float(max_level)

    return RouteRiskSummary(
        distance_mi=distance,
        miles_by_level=miles_by_level,
        avg_risk=avg,
        max_level=max_level,
    )
