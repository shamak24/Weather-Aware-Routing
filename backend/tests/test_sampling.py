from datetime import UTC, datetime, timedelta

import pytest

from domain.geo import cumulative_miles, haversine_mi
from domain.sampling import checkpoint_miles, sample_checkpoints

DEPART = datetime(2026, 12, 12, 6, 0, tzinfo=UTC)

# Due-east line along the equator: 1° of longitude ≈ 69.09 mi.
MI_PER_DEG = haversine_mi((0, 0), (0, 1))


def equator_line(miles: float, steps: int = 20):
    span = miles / MI_PER_DEG
    return [(0.0, span * i / steps) for i in range(steps + 1)]


def test_haversine_known_distance():
    # Denver to Chicago is ~920 mi great-circle.
    assert haversine_mi((39.7392, -104.9903), (41.8781, -87.6298)) == pytest.approx(920, rel=0.01)


@pytest.mark.parametrize(
    ("total", "interval", "expected"),
    [
        (100, 25, [0, 25, 50, 75, 100]),
        (110, 25, [0, 25, 50, 75, 100, 110]),
        (100.3, 25, [0, 25, 50, 75, 100.3]),  # 100 is within 0.5 mi of the end: merged
        (8, 10, [0, 8]),  # shorter than one interval: origin + destination
    ],
)
def test_checkpoint_miles(total, interval, expected):
    assert checkpoint_miles(total, interval) == pytest.approx(expected)


def test_checkpoints_lie_on_route_at_requested_spacing():
    line = equator_line(120)
    cps = sample_checkpoints(line, 50, DEPART, duration_s=7200)

    assert [round(c.mile, 3) for c in cps] == [0, 50, 100, round(cumulative_miles(line)[-1], 3)]
    for cp in cps:
        assert cp.lat == pytest.approx(0)
        assert cp.lon * MI_PER_DEG == pytest.approx(cp.mile, rel=1e-6)


def test_eta_is_proportional_without_anchors():
    line = equator_line(100)
    cps = sample_checkpoints(line, 25, DEPART, duration_s=4 * 3600)

    assert cps[0].eta == DEPART
    assert cps[2].eta - DEPART == pytest.approx(timedelta(hours=2), abs=timedelta(seconds=1))
    assert cps[-1].eta - DEPART == timedelta(hours=4)


def test_time_anchors_shape_the_eta():
    # First half (vertices 0..10) is slow: 3 h; second half: 1 h.
    line = equator_line(100, steps=20)
    cps = sample_checkpoints(line, 25, DEPART, duration_s=4 * 3600, time_anchors=[(10, 3 * 3600)])

    elapsed_h = [round(c.elapsed_s / 3600, 3) for c in cps]
    assert elapsed_h == [0, 1.5, 3, 3.5, 4]


@pytest.mark.parametrize(
    "kwargs",
    [
        {"polyline": [(0, 0)]},
        {"polyline": [(0, 0), (0, 0)]},
        {"departure": datetime(2026, 12, 12, 6, 0)},  # naive
        {"duration_s": -1},
        {"interval_mi": 0},
        {"time_anchors": [(99, 10)]},
        {"time_anchors": [(10, 9999)]},  # later than the arrival time at the end
    ],
)
def test_invalid_inputs_rejected(kwargs):
    args = {
        "polyline": equator_line(100),
        "interval_mi": 25,
        "departure": DEPART,
        "duration_s": 3600,
    } | kwargs
    with pytest.raises(ValueError):
        sample_checkpoints(**args)
