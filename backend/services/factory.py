"""Builds provider adapters from settings (real APIs, or demo stand-ins)."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass

from django.conf import settings
from django.core.cache import cache

from .demo import DemoGeocoder, DemoRouter, DemoWeather
from .http import make_client
from .tomtom import TomTomClient
from .trip_planner import TripPlanner
from .weather import OpenMeteoClient


@dataclass(frozen=True, slots=True)
class Providers:
    router: TomTomClient | DemoRouter
    geocoder: TomTomClient | DemoGeocoder
    weather: OpenMeteoClient | DemoWeather

    def planner(self) -> TripPlanner:
        return TripPlanner(self.router, self.weather, tare_lbs=settings.TRUCK_TARE_LBS)


@asynccontextmanager
async def providers() -> AsyncIterator[Providers]:
    if settings.DEMO_PROVIDERS:
        yield Providers(DemoRouter(), DemoGeocoder(), DemoWeather())
        return
    async with make_client() as http:
        weather = OpenMeteoClient(
            http, settings.OPEN_METEO_BASE_URL, api_key=settings.OPEN_METEO_API_KEY, cache=cache
        )
        # TomTom raises ProviderNotConfigured here if the key is missing.
        tomtom = TomTomClient(settings.TOMTOM_API_KEY, http)
        yield Providers(tomtom, tomtom, weather)
