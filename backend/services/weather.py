"""Open-Meteo adapter: hourly forecasts for many points in few requests.

* Points are snapped to a 0.05° grid (≈3.5 mi, finer than the forecast models
  themselves), so nearby checkpoints, the three overlapping routes and repeat
  queries share one forecast and one cache entry.
* Uncached points are fetched in batches; Open-Meteo accepts comma-separated
  coordinate lists and returns one series per point, in order.
* Precipitation values are totals for the *preceding* hour. They are treated
  as rates centred half an hour before their timestamp, so interpolating at a
  checkpoint's ETA uses the hour the truck is actually driving through.

Docs: https://open-meteo.com/en/docs
"""

from __future__ import annotations

import asyncio
import bisect
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Protocol

import httpx

from domain.types import LatLon, Weather

from .errors import ProviderError, WeatherUnavailable
from .http import get_json

PROVIDER = "Open-Meteo"
GRID_DEG = 0.05
HOUR_S = 3600
PRECIP_SHIFT_S = HOUR_S // 2
HOURLY_VARS = ("wind_speed_10m", "wind_gusts_10m", "rain", "showers", "snowfall")


class Cache(Protocol):
    def get_many(self, keys: list[str]) -> dict: ...
    def set_many(self, data: dict, timeout: int | None = ...) -> object: ...


Values = list[float | None]


def snap(point: LatLon) -> LatLon:
    lat, lon = point
    return (round(round(lat / GRID_DEG) * GRID_DEG, 2), round(round(lon / GRID_DEG) * GRID_DEG, 2))


def floor_hour(when: datetime) -> datetime:
    return when.astimezone(UTC).replace(minute=0, second=0, microsecond=0)


def ceil_hour(when: datetime) -> datetime:
    floored = floor_hour(when)
    return floored if floored == when.astimezone(UTC) else floored + timedelta(hours=1)


def _interp(times: list[int], values: Values, x: float) -> float | None:
    """Linear interpolation that tolerates missing (None) neighbours."""
    if len(times) < 2 or x < times[0] or x > times[-1]:
        raise WeatherUnavailable(PROVIDER, "requested time is outside the forecast window")
    i = min(bisect.bisect_right(times, x) - 1, len(times) - 2)
    a, b = values[i], values[i + 1]
    if a is None or b is None:
        return a if b is None else b
    t = (x - times[i]) / (times[i + 1] - times[i])
    return a + (b - a) * t


@dataclass(frozen=True, slots=True)
class HourlySeries:
    times: list[int]  # unix seconds, hourly, UTC
    wind_mph: Values
    gust_mph: Values
    rain_in: Values  # rain + showers, preceding-hour totals
    snow_in: Values  # snowfall, preceding-hour totals

    def at(self, when: datetime) -> Weather:
        """Conditions at ``when``, interpolated between hourly values."""
        x = when.timestamp()
        wind = _interp(self.times, self.wind_mph, x)  # also validates the window
        precip_times = [t - PRECIP_SHIFT_S for t in self.times]
        # Clamp so the first/last half hour of the window still resolves.
        px = min(max(x, precip_times[0]), precip_times[-1])
        rain = _interp(precip_times, self.rain_in, px)
        snow = _interp(precip_times, self.snow_in, px)
        if wind is None or rain is None or snow is None:
            raise WeatherUnavailable(PROVIDER, "forecast has gaps at the requested time")
        return Weather(
            wind_mph=wind,
            rain_in_hr=max(rain, 0.0),
            snow_in_hr=max(snow, 0.0),
            gust_mph=_interp(self.times, self.gust_mph, x),
        )

    def to_cache(self) -> tuple:
        return (self.times, self.wind_mph, self.gust_mph, self.rain_in, self.snow_in)

    @classmethod
    def from_cache(cls, data: tuple) -> HourlySeries:
        return cls(*data)


def _sum(a: float | None, b: float | None) -> float | None:
    if a is None and b is None:
        return None
    return (a or 0.0) + (b or 0.0)


def parse_location(payload: dict) -> HourlySeries:
    try:
        hourly = payload["hourly"]
        times = [int(t) for t in hourly["time"]]
        return HourlySeries(
            times=times,
            wind_mph=hourly["wind_speed_10m"],
            gust_mph=hourly["wind_gusts_10m"],
            rain_in=[_sum(r, s) for r, s in zip(hourly["rain"], hourly["showers"], strict=True)],
            snow_in=hourly["snowfall"],
        )
    except (KeyError, TypeError, ValueError) as exc:
        raise ProviderError(PROVIDER, f"unexpected forecast format ({exc})") from exc


class OpenMeteoClient:
    def __init__(
        self,
        client: httpx.AsyncClient,
        base_url: str,
        *,
        api_key: str = "",
        cache: Cache | None = None,
        cache_ttl_s: int = 1800,
        batch_size: int = 100,
        max_concurrency: int = 4,
    ):
        self._client = client
        self._url = base_url
        self._key = api_key
        self._cache = cache
        self._ttl = cache_ttl_s
        self._batch = batch_size
        self._sem = asyncio.Semaphore(max_concurrency)

    async def hourly(
        self, points: Sequence[LatLon], start: datetime, end: datetime
    ) -> list[HourlySeries]:
        """Hourly series covering [start, end] for each point, aligned with ``points``."""
        if start.tzinfo is None or end.tzinfo is None:
            raise ValueError("start and end must be timezone-aware")
        start_h, end_h = floor_hour(start), ceil_hour(end)
        if end_h <= start_h:
            end_h = start_h + timedelta(hours=1)
        window = f"{start_h:%Y-%m-%dT%H:%M}|{end_h:%Y-%m-%dT%H:%M}"

        snapped = [snap(p) for p in points]
        unique = list(dict.fromkeys(snapped))
        keys = {p: f"om:{p[0]:.2f},{p[1]:.2f}|{window}" for p in unique}

        found: dict[LatLon, HourlySeries] = {}
        if self._cache is not None:
            cached = self._cache.get_many(list(keys.values()))
            for p, key in keys.items():
                if key in cached:
                    found[p] = HourlySeries.from_cache(cached[key])

        missing = [p for p in unique if p not in found]
        batches = [missing[i : i + self._batch] for i in range(0, len(missing), self._batch)]
        results = await asyncio.gather(*(self._fetch(b, start_h, end_h) for b in batches))
        fresh = {
            p: s
            for batch, series in zip(batches, results, strict=True)
            for p, s in zip(batch, series, strict=True)
        }
        if self._cache is not None and fresh:
            self._cache.set_many({keys[p]: s.to_cache() for p, s in fresh.items()}, self._ttl)
        found.update(fresh)

        return [found[p] for p in snapped]

    async def _fetch(
        self, points: list[LatLon], start_h: datetime, end_h: datetime
    ) -> list[HourlySeries]:
        params = {
            "latitude": ",".join(f"{lat:.2f}" for lat, _ in points),
            "longitude": ",".join(f"{lon:.2f}" for _, lon in points),
            "hourly": ",".join(HOURLY_VARS),
            "wind_speed_unit": "mph",
            "precipitation_unit": "inch",
            "timezone": "GMT",
            "timeformat": "unixtime",
            "start_hour": f"{start_h:%Y-%m-%dT%H:%M}",
            "end_hour": f"{end_h:%Y-%m-%dT%H:%M}",
        }
        if self._key:
            params["apikey"] = self._key
        async with self._sem:
            status, body = await get_json(self._client, PROVIDER, self._url, params)

        if status != 200 or (isinstance(body, dict) and body.get("error")):
            reason = body.get("reason", "unknown error") if isinstance(body, dict) else "error"
            if status == 400:
                raise WeatherUnavailable(PROVIDER, reason, status)
            raise ProviderError(PROVIDER, reason, status)

        payloads = body if isinstance(body, list) else [body]
        if len(payloads) != len(points):
            raise ProviderError(PROVIDER, "forecast count does not match requested points")
        return [parse_location(p) for p in payloads]
