import asyncio
from datetime import UTC, datetime, timedelta

import pytest

from domain.geo import cumulative_miles
from domain.types import RiskLevel
from services.errors import NoRouteFound, ProviderRateLimited
from services.tomtom import ProviderRoute
from services.trip_planner import METERS_PER_MILE, InvalidTrip, TripPlanner, TripRequest
from services.weather import HourlySeries

NOW = datetime(2026, 12, 12, 5, 0, tzinfo=UTC)
ORIGIN, DEST = (40.0, -100.0), (40.0, -98.0)


def provider_route(lat, *, hours=3.0, scale=1.0):
    poly = [(lat if 0 < i < 40 else 40.0, -100 + 2 * i / 40) for i in range(41)]
    return ProviderRoute(
        polyline=poly,
        distance_m=cumulative_miles(poly)[-1] * METERS_PER_MILE * scale,
        duration_s=hours * 3600,
        traffic_delay_s=0,
        time_anchors=[],
    )


class FakeRouter:
    def __init__(self, primary, via_results=()):
        self.primary = primary
        self.via_results = list(via_results)
        self.calls = []

    @property
    def fallback_kinds(self):
        return [kind for kind, *_ in self.calls[1:]]

    async def routes(
        self, waypoints, *, vehicle_weight_lbs, depart_at=None, max_alternatives=0, avoid_boxes=()
    ):
        kind = "avoid" if avoid_boxes else ("via" if len(waypoints) == 3 else "primary")
        self.calls.append((kind, list(waypoints), vehicle_weight_lbs, depart_at, max_alternatives))
        if kind == "primary":
            return self.primary
        if not self.via_results:
            raise NoRouteFound("TomTom", "nothing left")
        result = self.via_results.pop(0)
        if isinstance(result, Exception):
            raise result
        return [result]


class FakeWeather:
    def __init__(self, wind_for_lat):
        self.wind_for_lat = wind_for_lat
        self.requests = []

    async def hourly(self, points, start, end):
        self.requests.append((len(points), start, end))
        t0 = int(start.replace(minute=0).timestamp())
        hours = int((end - start).total_seconds() // 3600) + 3
        out = []
        for lat, _ in points:
            n = hours
            out.append(
                HourlySeries(
                    times=[t0 + i * 3600 for i in range(n)],
                    wind_mph=[self.wind_for_lat(lat)] * n,
                    gust_mph=[None] * n,
                    rain_in=[0.0] * n,
                    snow_in=[0.0] * n,
                )
            )
        return out


def request(**overrides):
    base = {
        "origin": ORIGIN,
        "destination": DEST,
        "departure": NOW + timedelta(hours=2),
        "load_lbs": 42_000,
        "interval_mi": 10,
    }
    return TripRequest(**(base | overrides))


def planner(router, weather):
    return TripPlanner(router, weather, tare_lbs=35_000, clock=lambda: NOW)


def windy_north(lat):
    return 40 if lat > 40.05 else 5


def test_plans_three_routes_and_recommends_the_calm_one():
    router = FakeRouter([provider_route(40.0, hours=3), provider_route(40.3, hours=2)])
    router.via_results = [provider_route(39.7, hours=3.5)]
    weather = FakeWeather(windy_north)

    plan = asyncio.run(planner(router, weather).plan(request()))

    assert [r.id for r in plan.routes] == ["A", "B", "C"]
    b = plan.routes[1]
    assert b.risk.miles(RiskLevel.SEVERE) > 0
    assert any("load over 40,000 lb" in d for c in b.checkpoints for d in c.assessment.drivers)
    assert plan.recommendation.recommended_id == "A"
    assert plan.recommendation.ranking == ["A", "C", "B"]
    assert len(weather.requests) == 1
    assert weather.requests[0][0] == sum(len(r.checkpoints) for r in plan.routes)
    _, _, weight, depart_at, max_alts = router.calls[0]
    assert weight == 77_000
    assert depart_at == NOW + timedelta(hours=2)
    assert max_alts == 2


def test_checkpoint_miles_match_provider_road_distance():
    router = FakeRouter(
        [provider_route(40.0, scale=1.05), provider_route(40.3), provider_route(39.7)]
    )
    plan = asyncio.run(planner(router, FakeWeather(lambda lat: 5)).plan(request()))

    a = plan.routes[0]
    assert a.checkpoints[-1].position.mile == pytest.approx(a.distance_mi)
    assert sum(a.risk.miles_by_level.values()) == pytest.approx(a.distance_mi)
    assert [round(c.position.mile, 6) for c in a.checkpoints[:3]] == [0, 10, 20]


def test_avoid_boxes_are_tried_before_via_points():
    router = FakeRouter([provider_route(40.0)])
    router.via_results = [provider_route(40.4), provider_route(39.6)]

    plan = asyncio.run(planner(router, FakeWeather(lambda lat: 5)).plan(request()))

    assert len(plan.routes) == 3
    assert router.fallback_kinds == ["avoid", "avoid"]


def test_falls_back_to_via_points_skipping_duplicates_and_failures():
    router = FakeRouter([provider_route(40.0)])
    router.via_results = [
        provider_route(40.0),
        NoRouteFound("TomTom", "no way around the boxes"),
        provider_route(40.4),
        provider_route(39.6),
    ]

    plan = asyncio.run(planner(router, FakeWeather(lambda lat: 5)).plan(request()))

    assert len(plan.routes) == 3
    assert plan.routes[1].polyline[20][0] == pytest.approx(40.4)
    assert router.fallback_kinds[:2] == ["avoid", "avoid"]
    assert set(router.fallback_kinds[2:]) == {"via"}


def test_rate_limit_during_fallback_is_not_swallowed():
    router = FakeRouter([provider_route(40.0)])
    router.via_results = [ProviderRateLimited("TomTom", "quota")] + [provider_route(41)] * 3

    with pytest.raises(ProviderRateLimited):
        asyncio.run(planner(router, FakeWeather(lambda lat: 5)).plan(request()))


def test_departure_now_is_sent_as_now():
    router = FakeRouter([provider_route(40.0), provider_route(40.3), provider_route(39.7)])

    asyncio.run(planner(router, FakeWeather(lambda lat: 5)).plan(request(departure=NOW)))

    assert router.calls[0][3] is None


@pytest.mark.parametrize(
    "overrides",
    [
        {"departure": NOW - timedelta(hours=2)},
        {"departure": NOW + timedelta(days=8)},
        {"departure": datetime(2026, 12, 12, 9, 0)},
        {"interval_mi": 15},
        {"load_lbs": -5},
        {"destination": ORIGIN},
    ],
)
def test_invalid_trips_rejected(overrides):
    router = FakeRouter([provider_route(40.0)])
    with pytest.raises(InvalidTrip):
        asyncio.run(planner(router, FakeWeather(lambda lat: 5)).plan(request(**overrides)))
    assert router.calls == []
