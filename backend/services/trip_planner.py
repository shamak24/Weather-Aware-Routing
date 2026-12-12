from __future__ import annotations

import asyncio
import dataclasses
import functools
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Protocol

from domain.alternatives import Box, avoid_boxes, is_duplicate, via_points
from domain.geo import cumulative_miles, haversine_mi
from domain.recommend import Recommendation, RouteOption, recommend
from domain.risk import RiskAssessment, assess
from domain.sampling import ALLOWED_INTERVALS_MI, CheckpointPosition, sample_checkpoints
from domain.scoring import RouteRiskSummary, summarize_route
from domain.types import LatLon, Weather

from .errors import ProviderError, ProviderRateLimited
from .tomtom import ProviderRoute
from .weather import HourlySeries

METERS_PER_MILE = 1609.344
MAX_DEPARTURE_AHEAD = timedelta(days=7)
DEPARTURE_GRACE = timedelta(hours=1)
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
        avoid_boxes: Sequence[Box] = (),
    ) -> list[ProviderRoute]: ...


class WeatherSource(Protocol):
    async def hourly(
        self, points: Sequence[LatLon], start: datetime, end: datetime
    ) -> list[HourlySeries]: ...


class InvalidTrip(ValueError):
    pass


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
        route = functools.partial(
            self._router.routes,
            vehicle_weight_lbs=req.load_lbs + self._tare,
            depart_at=depart_at,
        )
        ends = [req.origin, req.destination]
        routes = (await route(ends, max_alternatives=self._wanted - 1))[: self._wanted]
        if len(routes) >= self._wanted:
            return routes

        trip_mi = haversine_mi(req.origin, req.destination)
        existing = [r.polyline for r in routes]
        attempts = []
        for half_mi in (max(5.0, trip_mi * 0.03), max(10.0, trip_mi * 0.07)):
            if boxes := avoid_boxes(existing, req.origin, req.destination, half_mi):
                attempts.append(route(ends, avoid_boxes=boxes))
        await self._add_distinct(routes, attempts)
        if len(routes) >= self._wanted:
            return routes

        vias = via_points(req.origin, req.destination)
        await self._add_distinct(routes, [route([req.origin, v, req.destination]) for v in vias])
        return routes

    async def _add_distinct(self, routes: list[ProviderRoute], attempts: list) -> None:
        for result in await asyncio.gather(*attempts, return_exceptions=True):
            if len(routes) >= self._wanted:
                return
            if isinstance(result, ProviderRateLimited):
                raise result
            if isinstance(result, ProviderError):
                continue
            if isinstance(result, BaseException):
                raise result
            candidate = result[0]
            if not is_duplicate(candidate.polyline, [r.polyline for r in routes]):
                routes.append(candidate)
