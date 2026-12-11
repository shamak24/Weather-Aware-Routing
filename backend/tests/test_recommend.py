import pytest

from domain.recommend import RouteOption, recommend
from domain.scoring import RouteRiskSummary
from domain.types import RiskLevel as R

HOUR = 3600


def route(
    rid,
    *,
    severe=0.0,
    high=0.0,
    no_travel=0.0,
    avg=0.0,
    hours=10.0,
) -> RouteOption:
    miles = dict.fromkeys(R, 0.0) | {R.SEVERE: severe, R.HIGH: high, R.NO_TRAVEL: no_travel}
    summary = RouteRiskSummary(
        distance_mi=600, miles_by_level=miles, avg_risk=avg, max_level=max(R)
    )
    return RouteOption(id=rid, name=f"Route {rid}", duration_s=hours * HOUR, risk=summary)


def test_fewest_severe_miles_wins_over_everything_below_it():
    result = recommend(
        [
            route("A", severe=10, high=0, avg=0.1, hours=8),
            route("B", severe=0, high=200, avg=2.5, hours=14),
        ]
    )

    assert result.recommended_id == "B"
    assert result.reason == "Fewest Severe miles: 0.0 mi vs 10.0 mi on Route A."


def test_high_miles_break_severe_tie():
    result = recommend([route("A", severe=5, high=50), route("B", severe=5, high=20)])

    assert result.ranking == ["B", "A"]
    assert result.reason.startswith("Fewest High miles")


def test_average_risk_breaks_mileage_tie():
    result = recommend([route("A", avg=0.9), route("B", avg=0.4)])

    assert result.recommended_id == "B"
    assert result.reason == "Lowest average risk: 0.40 vs 0.90 on Route A."


def test_travel_time_is_last_tiebreaker():
    result = recommend([route("A", hours=10.5), route("B", hours=9.25), route("C", hours=11)])

    assert result.ranking == ["B", "A", "C"]
    assert result.reason == "Shortest travel time: 9 h 15 min vs 10 h 30 min on Route A."


def test_float_noise_does_not_decide():
    # 0.04 mi of Severe difference rounds away; the much shorter route should win.
    result = recommend([route("A", severe=25.01, hours=12), route("B", severe=25.04, hours=9)])

    assert result.recommended_id == "B"
    assert result.reason.startswith("Shortest travel time")


def test_no_travel_route_never_wins():
    result = recommend(
        [
            route("A", no_travel=1, severe=0, hours=5),
            route("B", severe=300, high=300, avg=3, hours=20),
        ]
    )

    assert result.recommended_id == "B"
    assert result.reason == "Fewest No Travel miles: 0.0 mi vs 1.0 mi on Route A."


def test_all_routes_blocked_recommends_nothing():
    result = recommend([route("A", no_travel=40), route("B", no_travel=15)])

    assert result.all_routes_blocked
    assert result.recommended_id is None
    assert result.ranking == ["B", "A"]
    assert "Route B" in result.reason and "15.0 mi" in result.reason


def test_full_tie_keeps_provider_order():
    result = recommend([route("A"), route("B")])

    assert result.ranking == ["A", "B"]
    assert result.reason == "Tied with Route B on every criterion."


def test_single_route():
    result = recommend([route("A", high=10)])

    assert result.recommended_id == "A"
    assert result.reason == "Only one route available."


def test_empty_input_rejected():
    with pytest.raises(ValueError):
        recommend([])
