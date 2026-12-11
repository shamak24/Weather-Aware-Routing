import pytest

from domain.alternatives import is_duplicate, overlap_fraction, via_points
from domain.geo import haversine_mi


def line(lat, lon0, lon1, steps=50):
    return [(lat, lon0 + (lon1 - lon0) * i / steps) for i in range(steps + 1)]


def test_via_points_are_perpendicular_and_symmetric():
    origin, dest = (40.0, -100.0), (40.0, -90.0)  # due east
    left, right = via_points(origin, dest, offsets=(0.2, -0.2))

    # Midpoint longitude, pushed north (left of travel) and south.
    assert left[1] == pytest.approx(-95.0)
    assert right[1] == pytest.approx(-95.0)
    assert left[0] > 40 > right[0]
    trip = haversine_mi(origin, dest)
    assert haversine_mi((40.0, -95.0), left) == pytest.approx(0.2 * trip, rel=0.02)


def test_same_route_fully_overlaps():
    route = line(40, -100, -98)
    assert overlap_fraction(route, route) == 1.0


def test_parallel_route_far_away_does_not_overlap():
    assert overlap_fraction(line(40, -100, -98), line(40.5, -100, -98)) == 0.0


def test_partial_overlap_is_proportional():
    # ~53 mi shared, then a ~35 mi jump north and ~53 mi on a parallel road.
    shared = line(40, -100, -99)
    detour = shared + line(40.5, -99, -98)
    frac = overlap_fraction(detour, line(40, -100, -98))

    assert frac == pytest.approx(53 / 141, abs=0.05)


def test_is_duplicate_uses_threshold():
    base = line(40, -100, -98)
    nearly_same = [(lat + 0.005, lon) for lat, lon in base]  # ~0.35 mi north

    assert is_duplicate(nearly_same, [base])
    assert not is_duplicate(line(41, -100, -98), [base])
