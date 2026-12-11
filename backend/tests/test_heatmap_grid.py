import pytest

from domain.geo import cumulative_miles, haversine_mi, simplify
from domain.heatmap import corridor_grid
from domain.sampling import sub_path


def line(lat, lon0, lon1, steps=100):
    return [(lat, lon0 + (lon1 - lon0) * i / steps) for i in range(steps + 1)]


def test_grid_covers_the_corridor_only():
    path = line(40, -100, -95)
    grid = corridor_grid([path], buffer_mi=30, max_points=350)

    assert 0 < len(grid.points) <= 350
    for p in grid.points:
        assert min(haversine_mi(p, q) for q in path) <= 30.5
    # Something both north and south of the road.
    assert any(p[0] > 40.2 for p in grid.points)
    assert any(p[0] < 39.8 for p in grid.points)


def test_long_trips_get_coarser_spacing_but_stay_under_the_cap():
    short = corridor_grid([line(40, -100, -99)])
    long = corridor_grid([line(40, -120, -80, steps=400)])

    assert long.spacing_mi > short.spacing_mi
    assert len(long.points) <= 350


def test_grid_needs_valid_paths():
    with pytest.raises(ValueError):
        corridor_grid([[(0, 0)]])


def test_simplify_keeps_shape_and_endpoints():
    straight = line(40, -100, -99, steps=500)
    bent = straight + [(40.5, -99.0)]

    out = simplify(bent, 0.001)

    assert out == [straight[0], straight[-1], (40.5, -99.0)]


def test_sub_path_has_exact_endpoints():
    path = line(0, 0, 1, steps=10)
    cum = cumulative_miles(path)

    piece = sub_path(path, cum, 10, 30)

    assert cumulative_miles(piece)[-1] == pytest.approx(20, rel=1e-6)
    assert len(piece) > 2
