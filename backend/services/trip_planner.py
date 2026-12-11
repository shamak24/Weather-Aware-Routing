"""Orchestrates a trip plan: routes -> checkpoints -> weather -> risk -> recommendation.

All I/O goes through the ``Router`` and ``WeatherSource`` protocols, so tests
can drive the full flow with in-memory fakes.
"""

from __future__ import annotations

import asyncio
import dataclasses
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Protocol

from domain.alternatives import is_duplicate, via_points
from domain.geo import cumulative_miles, haversine_mi
from domain.recommend import Recommendation, RouteOption, recommend
from domain.risk import RiskAssessment, assess
from domain.sampling import ALLOWED_INTERVALS_MI, CheckpointPosition, sample_checkpoints
from domain.scoring import RouteRiskSummary, summarize_route
from domain.types import LatLon, Weather

from .errors import NoRouteFound, ProviderError, ProviderRateLimited
from .tomtom import ProviderRoute
from .weather import HourlySeries

METERS_PER_MILE = 1609.344
MAX_DEPARTURE_AHEAD = timedelta(days=7)
DEPARTURE_GRACE = timedelta(hours=1)  # allow "now-ish" departures entered a bit late
MIN_TRIP_MI = 1.0
ROUTE_IDS = "ABC"


class Router(Protocol):
    async def routes(
        self,
        waypoints: Sequence[LatLon],
        *,
        vehicle_weight_lbs: float,
        depart_at: datetime | None = None,
        max_alternatives: int = 0,
    ) -> list[ProviderRoute]: ...


class WeatherSource(Protocol):
    async def hourly(
        self, points: Sequence[LatLon], start: datetime, end: datetime
    ) -> list[HourlySeries]: ...


class InvalidTrip(ValueError):
    """The request is well-formed but cannot be planned (e.g. departure too far ahead)."""


@dataclass(frozen=True, slots=True)
class TripRequest:
    origin: LatLon
    destination: LatLon
    departure: datetime
    load_lbs: float
    interval_mi: int


@dataclass(frozen=True, slots=True)
class PlannedCheckpoint:
    position: CheckpointPosition
    weather: Weather
    assessment: RiskAssessment


@dataclass(frozen=True, slots=True)
class PlannedRoute:
    id: str
    name: str
    polyline: list[LatLon]
    distance_mi: float
    duration_s: float
    traffic_delay_s: float
    checkpoints: list[PlannedCheckpoint]
    risk: RouteRiskSummary

    @property
    def arrival(self) -> datetime:
        return self.checkpoints[-1].position.eta


@dataclass(frozen=True, slots=True)
class TripPlan:
    request: TripRequest
    routes: list[PlannedRoute]
    recommendation: Recommendation


class TripPlanner:
    def __init__(
        self,
        router: Router,
        weather: WeatherSource,
        *,
        tare_lbs: float,
        wanted_routes: int = 3,
        clock: Callable[[], datetime] = lambda: datetime.now(UTC),
    ):
        self._router = router
        self._weather = weather
        self._tare = tare_lbs
        self._wanted = wanted_routes
        self._clock = clock

    def _validate(self, req: TripRequest, now: datetime) -> None:
        if req.departure.tzinfo is None:
            raise InvalidTrip("departure must include a timezone")
        if req.departure < now - DEPARTURE_GRACE:
            raise InvalidTrip("departure is in the past")
        if req.departure > now + MAX_DEPARTURE_AHEAD:
            raise InvalidTrip("departure must be within 7 days (forecast horizon)")
        if req.interval_mi not in ALLOWED_INTERVALS_MI:
            raise InvalidTrip(f"interval must be one of {ALLOWED_INTERVALS_MI} miles")
        if req.load_lbs < 0:
            raise InvalidTrip("load must be non-negative")
        if haversine_mi(req.origin, req.destination) < MIN_TRIP_MI:
            raise InvalidTrip("origin and destination are too close together")

    async def plan(self, req: TripRequest) -> TripPlan:
        now = self._clock()
        self._validate(req, now)
        # TomTom rejects past departure times; "now" is equivalent for near-term trips.
        depart_at = req.departure if req.departure > now + timedelta(minutes=1) else None

        provider_routes = await self._route_options(req, depart_at)
        positions = [self._checkpoints(req, r) for r in provider_routes]

        all_points = [(c.lat, c.lon) for cps in positions for c in cps]
        last_eta = max(cps[-1].eta for cps in positions)
        series = await self._weather.hourly(all_points, req.departure, last_eta)

        routes: list[PlannedRoute] = []
        offset = 0
        for i, (pr, cps) in enumerate(zip(provider_routes, positions, strict=True)):
            planned = []
            for cp, s in zip(cps, series[offset : offset + len(cps)], strict=True):
                weather = s.at(cp.eta)
                planned.append(PlannedCheckpoint(cp, weather, assess(weather, req.load_lbs)))
            offset += len(cps)
            routes.append(
                PlannedRoute(
                    id=ROUTE_IDS[i],
                    name=f"Route {ROUTE_IDS[i]}",
                    polyline=pr.polyline,
                    distance_mi=pr.distance_m / METERS_PER_MILE,
                    duration_s=pr.duration_s,
                    traffic_delay_s=pr.traffic_delay_s,
                    checkpoints=planned,
                    risk=summarize_route([(c.position.mile, c.assessment.level) for c in planned]),
                )
            )

        options = [RouteOption(r.id, r.name, r.duration_s, r.risk) for r in routes]
        return TripPlan(request=req, routes=routes, recommendation=recommend(options))

    def _checkpoints(self, req: TripRequest, route: ProviderRoute) -> list[CheckpointPosition]:
        # The polyline's measured length differs slightly from the provider's road distance
        # (what the odometer shows). Space checkpoints and report miles in road miles, so
        # "every 25 miles" means 25 odometer miles and per-level mileage sums to the route length.
        polyline_mi = cumulative_miles(route.polyline)[-1]
        road_mi = route.distance_m / METERS_PER_MILE
        scale = road_mi / polyline_mi if polyline_mi > 0 and road_mi > 0 else 1.0
        cps = sample_checkpoints(
            route.polyline,
            req.interval_mi / scale,
            req.departure,
            route.duration_s,
            route.time_anchors,
        )
        return [dataclasses.replace(c, mile=c.mile * scale) for c in cps]

    async def _route_options(
        self, req: TripRequest, depart_at: datetime | None
    ) -> list[ProviderRoute]:
        weight = req.load_lbs + self._tare
        routes = await self._router.routes(
            [req.origin, req.destination],
            vehicle_weight_lbs=weight,
            depart_at=depart_at,
            max_alternatives=self._wanted - 1,
        )
        routes = routes[: self._wanted]
        if len(routes) >= self._wanted:
            return routes

        # Too few alternatives: force different corridors through sideways via points.
        attempts = await asyncio.gather(
            *(
                self._router.routes(
                    [req.origin, via, req.destination],
                    vehicle_weight_lbs=weight,
                    depart_at=depart_at,
                )
                for via in via_points(req.origin, req.destination)
            ),
            return_exceptions=True,
        )
        for result in attempts:
            if isinstance(result, ProviderRateLimited):
                raise result
            if isinstance(result, (NoRouteFound, ProviderError)):
                continue  # via point unreachable (e.g. offshore); try the next one
            if isinstance(result, BaseException):
                raise result
            candidate = result[0]
            if not is_duplicate(candidate.polyline, [r.polyline for r in routes]):
                routes.append(candidate)
            if len(routes) == self._wanted:
                break
        return routes
