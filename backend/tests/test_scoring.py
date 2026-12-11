import pytest

from domain.scoring import summarize_route
from domain.types import RiskLevel as R


def test_each_stretch_takes_the_worse_endpoint():
    summary = summarize_route([(0, R.LOW), (25, R.HIGH), (50, R.LOW), (75, R.LOW), (100, R.SEVERE)])

    assert summary.miles(R.HIGH) == 50  # 0–25 and 25–50
    assert summary.miles(R.LOW) == 25  # 50–75
    assert summary.miles(R.SEVERE) == 25  # 75–100
    assert summary.miles(R.MODERATE) == 0
    assert summary.distance_mi == 100
    assert summary.max_level is R.SEVERE


def test_miles_by_level_add_up_to_distance():
    summary = summarize_route([(0, R.MODERATE), (10, R.LOW), (20, R.NO_TRAVEL), (27.5, R.LOW)])

    assert sum(summary.miles_by_level.values()) == pytest.approx(summary.distance_mi)


def test_average_risk_is_distance_weighted():
    # 0–75 High (score 2), 75–100 Low (score 0) -> 150 / 100
    summary = summarize_route([(0, R.HIGH), (75, R.HIGH), (100, R.LOW)])

    assert summary.avg_risk == pytest.approx((75 * 2 + 25 * 2) / 100)


def test_uneven_last_stretch_is_weighted_by_its_length():
    summary = summarize_route([(0, R.LOW), (25, R.LOW), (30, R.MODERATE)])

    assert summary.miles(R.MODERATE) == 5
    assert summary.avg_risk == pytest.approx(5 / 30)


def test_single_checkpoint():
    summary = summarize_route([(0, R.HIGH)])

    assert summary.distance_mi == 0
    assert summary.avg_risk == 2
    assert summary.max_level is R.HIGH


@pytest.mark.parametrize("bad", [[], [(10, R.LOW), (5, R.LOW)]])
def test_invalid_input(bad):
    with pytest.raises(ValueError):
        summarize_route(bad)
