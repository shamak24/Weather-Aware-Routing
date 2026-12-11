"""End-to-end check of the pure pipeline: sample -> assess -> summarize -> recommend."""

from datetime import UTC, datetime

from domain.geo import haversine_mi
from domain.recommend import RouteOption, recommend
from domain.risk import assess
from domain.sampling import sample_checkpoints
from domain.scoring import summarize_route
from domain.types import RiskLevel, Weather

DEPART = datetime(2026, 12, 12, 6, 0, tzinfo=UTC)
MI_PER_DEG = haversine_mi((0, 0), (0, 1))


def line(lat: float, miles: float):
    span = miles / MI_PER_DEG
    return [(lat, span * i / 10) for i in range(11)]


def evaluate(rid, polyline, hours, weather_at, load_lbs):
    cps = sample_checkpoints(polyline, 25, DEPART, duration_s=hours * 3600)
    levels = [(c.mile, assess(weather_at(c), load_lbs).level) for c in cps]
    summary = summarize_route(levels)
    return RouteOption(id=rid, name=f"Route {rid}", duration_s=hours * 3600, risk=summary)


def test_heavy_load_flips_the_recommendation_to_the_calm_detour():
    # Route A (fast) has 40 mph wind for its first 50 miles; route B (slow) is calm.
    def windy_start(cp):
        return Weather(wind_mph=40 if cp.mile <= 50 else 5, rain_in_hr=0, snow_in_hr=0)

    def calm(cp):
        return Weather(wind_mph=5, rain_in_hr=0, snow_in_hr=0)

    def plan(load):
        a = evaluate("A", line(0, 200), 3.5, windy_start, load)
        b = evaluate("B", line(1, 230), 4.0, calm, load)
        return a, recommend([a, b])

    light_a, light = plan(20_000)
    heavy_a, heavy = plan(45_000)

    # Light load: 40 mph is High, and B has no High miles, so B still wins on High miles.
    assert light_a.risk.miles(RiskLevel.HIGH) > 0
    assert light.recommended_id == "B"
    assert light.reason.startswith("Fewest High miles")
    # Heavy load: the load rule upgrades the same wind to Severe.
    assert heavy_a.risk.miles(RiskLevel.SEVERE) > 0
    assert heavy.recommended_id == "B"
    assert heavy.reason.startswith("Fewest Severe miles")
