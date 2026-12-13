from __future__ import annotations

import asyncio
import bisect
import time
from collections.abc import Sequence
from datetime import datetime

import httpx

from domain.types import LatLon

from .errors import ProviderError, WeatherUnavailable
from .http import get_json
from .weather import Cache, HourlySeries, snap

PROVIDER = "MET Norway"
BASE_URL = "https://api.met.no/weatherapi/locationforecast/2.0/complete"
HOUR_S = 3600
MS_TO_MPH = 2.236936
MM_TO_IN = 1 / 25.4
SNOW_BELOW_C = 0.5
SNOW_TO_LIQUID_RATIO = 10.0
PRECIP_BLOCKS = (("next_1_hours", 1), ("next_6_hours", 6))


def _epoch(iso: str) -> int:
    return int(datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp())


def _lerp(xs: list[int], ys: list[float | None], x: float) -> float | None:
    i = bisect.bisect_right(xs, x) - 1
    if i < 0:
        return ys[0]
    if i >= len(xs) - 1:
        return ys[-1]
    a, b = ys[i], ys[i + 1]
    if a is None or b is None:
        return a if b is None else b
    return a + (b - a) * (x - xs[i]) / (xs[i + 1] - xs[i])


def parse_forecast(payload: dict) -> HourlySeries:
    try:
        entries = payload["properties"]["timeseries"]
        instant_t: list[int] = []
        wind: list[float | None] = []
        gust: list[float | None] = []
        temp: list[float | None] = []
        hourly_precip_in: dict[int, float] = {}
        for entry in entries:
            t = _epoch(entry["time"])
            details = entry["data"]["instant"]["details"]
            instant_t.append(t)
            wind.append(details["wind_speed"] * MS_TO_MPH)
            g = details.get("wind_speed_of_gust")
            gust.append(None if g is None else g * MS_TO_MPH)
            temp.append(details.get("air_temperature"))
            for key, hours in PRECIP_BLOCKS:
                amount = entry["data"].get(key, {}).get("details", {}).get("precipitation_amount")
                if amount is not None:
                    for k in range(hours):
                        hourly_precip_in.setdefault(t + k * HOUR_S, amount * MM_TO_IN / hours)
                    break
    except (KeyError, TypeError, ValueError) as exc:
        raise ProviderError(PROVIDER, f"unexpected forecast format ({exc})") from exc
    if len(instant_t) < 2:
        raise WeatherUnavailable(PROVIDER, "forecast is empty")

    times = list(range(instant_t[0], instant_t[-1] + 1, HOUR_S))
    rain: list[float | None] = []
    snow: list[float | None] = []
    for label in times:
        rate = hourly_precip_in.get(label - HOUR_S)
        if rate is None:
            rain.append(None)
            snow.append(None)
            continue
        t_c = _lerp(instant_t, temp, label - HOUR_S / 2)
        if t_c is not None and t_c <= SNOW_BELOW_C:
            rain.append(0.0)
            snow.append(rate * SNOW_TO_LIQUID_RATIO)
        else:
            rain.append(rate)
            snow.append(0.0)

    return HourlySeries(
        times=times,
        wind_mph=[_lerp(instant_t, wind, t) for t in times],
        gust_mph=[_lerp(instant_t, gust, t) for t in times],
        rain_in=rain,
        snow_in=snow,
    )


class MetNorwayClient:
    def __init__(
        self,
        client: httpx.AsyncClient,
        *,
        user_agent: str,
        base_url: str = BASE_URL,
        cache: Cache | None = None,
        cache_ttl_s: int = 1800,
        max_concurrency: int = 8,
        max_per_second: float = 15.0,
    ):
        self._client = client
        self._url = base_url
        self._headers = {"User-Agent": user_agent}
        self._cache = cache
        self._ttl = cache_ttl_s
        self._sem = asyncio.Semaphore(max_concurrency)
        self._interval = 1.0 / max_per_second
        self._pace_lock = asyncio.Lock()
        self._next_slot = 0.0

    async def hourly(
        self, points: Sequence[LatLon], start: datetime, end: datetime
    ) -> list[HourlySeries]:
        snapped = [snap(p) for p in points]
        unique = list(dict.fromkeys(snapped))
        keys = {p: f"met:{p[0]:.2f},{p[1]:.2f}" for p in unique}

        found: dict[LatLon, HourlySeries] = {}
        if self._cache is not None:
            cached = self._cache.get_many(list(keys.values()))
            for p, key in keys.items():
                if key in cached:
                    found[p] = HourlySeries.from_cache(cached[key])

        missing = [p for p in unique if p not in found]
        fetched = await asyncio.gather(*(self._fetch(p) for p in missing))
        fresh = dict(zip(missing, fetched, strict=True))
        if self._cache is not None and fresh:
            self._cache.set_many({keys[p]: s.to_cache() for p, s in fresh.items()}, self._ttl)
        found.update(fresh)
        return [found[p] for p in snapped]

    async def _pace(self) -> None:
        async with self._pace_lock:
            now = time.monotonic()
            wait = self._next_slot - now
            self._next_slot = max(now, self._next_slot) + self._interval
        if wait > 0:
            await asyncio.sleep(wait)

    async def _fetch(self, point: LatLon) -> HourlySeries:
        lat, lon = point
        async with self._sem:
            await self._pace()
            status, body = await get_json(
                self._client,
                PROVIDER,
                self._url,
                {"lat": f"{lat:.4f}", "lon": f"{lon:.4f}"},
                headers=self._headers,
            )
        if status == 403:
            raise ProviderError(PROVIDER, "request refused; check MET_NORWAY_USER_AGENT", status)
        if status not in (200, 203) or not isinstance(body, dict):
            raise ProviderError(PROVIDER, f"unexpected response ({status})", status)
        return parse_forecast(body)
