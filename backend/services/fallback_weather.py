from __future__ import annotations

import logging
from collections.abc import Sequence
from datetime import datetime

from domain.types import LatLon

from .errors import ProviderError
from .trip_planner import WeatherSource
from .weather import HourlySeries

log = logging.getLogger(__name__)


class FallbackWeather:
    def __init__(self, primary: WeatherSource, fallback: WeatherSource):
        self._primary = primary
        self._fallback = fallback

    async def hourly(
        self, points: Sequence[LatLon], start: datetime, end: datetime
    ) -> list[HourlySeries]:
        try:
            return await self._primary.hourly(points, start, end)
        except ProviderError as exc:
            log.warning("Primary weather provider failed (%s); using fallback", exc)
            return await self._fallback.hourly(points, start, end)
