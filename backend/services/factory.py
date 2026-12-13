from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass

from django.conf import settings
from django.core.cache import cache

from .demo import DemoGeocoder, DemoRouter, DemoWeather
from .fallback_weather import FallbackWeather
from .http import make_client
from .met_norway import MetNorwayClient
from .tomtom import TomTomClient
from .trip_planner import TripPlanner
from .weather import OpenMeteoClient


@dataclass(frozen=True, slots=True)
class Providers:
    router: TomTomClient | DemoRouter
    geocoder: TomTomClient | DemoGeocoder
    weather: FallbackWeather | DemoWeather

    def planner(self) -> TripPlanner:
        return TripPlanner(self.router, self.weather, tare_lbs=settings.TRUCK_TARE_LBS)


@asynccontextmanager
async def providers() -> AsyncIterator[Providers]:
    if settings.DEMO_PROVIDERS:
        yield Providers(DemoRouter(), DemoGeocoder(), DemoWeather())
        return
    async with make_client() as http:
        weather = FallbackWeather(
            OpenMeteoClient(
                http, settings.OPEN_METEO_BASE_URL, api_key=settings.OPEN_METEO_API_KEY, cache=cache
            ),
            MetNorwayClient(http, user_agent=settings.MET_NORWAY_USER_AGENT, cache=cache),
        )
        tomtom = TomTomClient(settings.TOMTOM_API_KEY, http)
        yield Providers(tomtom, tomtom, weather)
