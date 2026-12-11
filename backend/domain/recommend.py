"""Rank route options and explain the pick.

Routes are compared lexicographically:

0. Fewest No Travel miles (not in the brief's list, but a route that crosses
   No Travel conditions must never beat one that doesn't)
1. Fewest Severe miles
2. Fewest High miles
3. Lowest average risk
4. Shortest travel time

Values are rounded before comparing (0.1 mi, 0.01 risk, 1 min) so float noise
never decides between two routes that are effectively tied.

If every route crosses No Travel conditions, nothing is recommended; the
ranking still lists the least-exposed route first.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass

from .scoring import RouteRiskSummary
from .types import RiskLevel


@dataclass(frozen=True, slots=True)
class RouteOption:
    id: str
    name: str
    duration_s: float
    risk: RouteRiskSummary


@dataclass(frozen=True, slots=True)
class Recommendation:
    recommended_id: str | None
    ranking: list[str]
    reason: str
    all_routes_blocked: bool


def _fmt_miles(value: float) -> str:
    return f"{value:.1f} mi"


def _fmt_duration(seconds: float) -> str:
    minutes = round(seconds / 60)
    return f"{minutes // 60} h {minutes % 60:02d} min"


@dataclass(frozen=True, slots=True)
class _Criterion:
    phrase: str
    key: Callable[[RouteOption], float]
    fmt: Callable[[float], str]


_CRITERIA = (
    _Criterion(
        "Fewest No Travel miles",
        lambda r: round(r.risk.miles(RiskLevel.NO_TRAVEL), 1),
        _fmt_miles,
    ),
    _Criterion(
        "Fewest Severe miles",
        lambda r: round(r.risk.miles(RiskLevel.SEVERE), 1),
        _fmt_miles,
    ),
    _Criterion(
        "Fewest High miles",
        lambda r: round(r.risk.miles(RiskLevel.HIGH), 1),
        _fmt_miles,
    ),
    _Criterion("Lowest average risk", lambda r: round(r.risk.avg_risk, 2), lambda v: f"{v:.2f}"),
    _Criterion("Shortest travel time", lambda r: round(r.duration_s / 60) * 60, _fmt_duration),
)


def sort_key(route: RouteOption) -> tuple[float, ...]:
    return tuple(c.key(route) for c in _CRITERIA)


def _explain(best: RouteOption, runner_up: RouteOption) -> str:
    for criterion in _CRITERIA:
        a, b = criterion.key(best), criterion.key(runner_up)
        if a != b:
            return (
                f"{criterion.phrase}: {criterion.fmt(a)} vs {criterion.fmt(b)} on {runner_up.name}."
            )
    return f"Tied with {runner_up.name} on every criterion."


def recommend(routes: Sequence[RouteOption]) -> Recommendation:
    if not routes:
        raise ValueError("at least one route is required")

    ranked = sorted(routes, key=sort_key)  # stable: ties keep provider order
    best = ranked[0]
    ranking = [r.id for r in ranked]
    no_travel_mi = best.risk.miles(RiskLevel.NO_TRAVEL)

    if no_travel_mi > 0:
        return Recommendation(
            recommended_id=None,
            ranking=ranking,
            reason=(
                "Every route crosses No Travel conditions. The least exposed is "
                f"{best.name} with {_fmt_miles(no_travel_mi)} of No Travel. "
                "Consider delaying departure."
            ),
            all_routes_blocked=True,
        )

    reason = "Only one route available." if len(ranked) == 1 else _explain(best, ranked[1])
    return Recommendation(
        recommended_id=best.id,
        ranking=ranking,
        reason=reason,
        all_routes_blocked=False,
    )
