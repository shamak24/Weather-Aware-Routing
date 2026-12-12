import pytest

from domain.alternatives import avoid_boxes, is_duplicate, overlap_fraction, via_points
from domain.geo import haversine_mi


def line(lat, lon0, lon1, steps=50):
    return [(lat, lon0 + (lon1 - lon0) * i / steps) for i in range(steps + 1)]


def test_via_points_are_perpendicular_and_symmetric():
    origin, dest = (40.0, -100.0), (40.0, -90.0)
    left, right = via_points(origin, dest, offsets=(0.2, -0.2))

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
    shared = line(40, -100, -99)
    detour = shared + line(40.5, -99, -98)
    frac = overlap_fraction(detour, line(40, -100, -98))

    assert frac == pytest.approx(53 / 141, abs=0.05)


def test_is_duplicate_uses_threshold():
    base = line(40, -100, -98)
    nearly_same = [(lat + 0.005, lon) for lat, lon in base]

    assert is_duplicate(nearly_same, [base])
    assert not is_duplicate(line(41, -100, -98), [base])


def inside(point, box):
    (s, w), (n, e) = box
    return s <= point[0] <= n and w <= point[1] <= e


def test_avoid_boxes_sit_on_the_route_middle():
    route = line(40, -100, -90)
    boxes = avoid_boxes([route], route[0], route[-1], half_size_mi=20)

    assert len(boxes) == 3
    centres = [((s + n) / 2, (w + e) / 2) for (s, w), (n, e) in boxes]
    assert [round(c[1], 1) for c in centres] == [-97.0, -95.0, -93.0]
    for (s, w), (n, _) in boxes:
        assert haversine_mi((s, w), (n, w)) == pytest.approx(40, rel=0.02)


def test_avoid_boxes_never_cover_the_endpoints():
    route = line(40, -100, -99.5)
    boxes = avoid_boxes([route], route[0], route[-1], half_size_mi=50)

    assert boxes
    for box in boxes:
        assert not inside(route[0], box)
        assert not inside(route[-1], box)
