"""Offline stand-ins for TomTom and Open-Meteo, enabled with DEMO_PROVIDERS=true.

For local development and demos when API keys or quotas are unavailable. The
data is synthetic: three curved routes between any two points, and a few storm
cells drifting east across North America with strong wind at their core, snow
north of 40°N and rain to the south. Never used unless explicitly enabled.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

from domain.geo import cumulative_miles, haversine_mi
from domain.types import LatLon

from .tomtom import Place, ProviderRoute
from .weather import HourlySeries, ceil_hour, floor_hour

METERS_PER_MILE = 1609.344

CITIES = [
    Place("Denver, CO", 39.7392, -104.9903),
    Place("Chicago, IL", 41.8781, -87.6298),
    Place("Dallas, TX", 32.7767, -96.7970),
    Place("Kansas City, MO", 39.0997, -94.5786),
    Place("Minneapolis, MN", 44.9778, -93.2650),
    Place("Salt Lake City, UT", 40.7608, -111.8910),
    Place("Phoenix, AZ", 33.4484, -112.0740),
    Place("Los Angeles, CA", 34.0522, -118.2437),
    Place("Seattle, WA", 47.6062, -122.3321),
    Place("Atlanta, GA", 33.7490, -84.3880),
    Place("Nashville, TN", 36.1627, -86.7816),
    Place("St. Louis, MO", 38.6270, -90.1994),
    Place("Omaha, NE", 41.2565, -95.9345),
    Place("Houston, TX", 29.7604, -95.3698),
    Place("Memphis, TN", 35.1495, -90.0490),
    Place("Indianapolis, IN", 39.7684, -86.1581),
    Place("Columbus, OH", 39.9612, -82.9988),
    Place("Pittsburgh, PA", 40.4406, -79.9959),
    Place("New York, NY", 40.7128, -74.0060),
    Place("Albuquerque, NM", 35.0844, -106.6504),
    Place("Oklahoma City, OK", 35.4676, -97.5164),
    Place("Cheyenne, WY", 41.1400, -104.8202),
    Place("Billings, MT", 45.7833, -108.5007),
    Place("Fargo, ND", 46.8772, -96.7898),
]


class DemoGeocoder:
    async def search(self, query: str, limit: int = 5) -> list[Place]:
        q = query.strip().lower()
        if not q:
            return []
        return [c for c in CITIES if q in c.label.lower()][:limit]


def _curve(a: LatLon, b: LatLon, bulge: float, step_mi: float = 1.0) -> list[LatLon]:
    """Dense arc from a to b, pushed sideways by ``bulge`` × straight-line length."""
    dist = haversine_mi(a, b)
    n = max(2, int(dist / step_mi))
    k = math.cos(math.radians((a[0] + b[0]) / 2))
    dx, dy = (b[1] - a[1]) * k, b[0] - a[0]
    length = math.hypot(dx, dy) or 1.0
    nx, ny = -dy / length, dx / length
    points = []
    for i in range(n + 1):
        t = i / n
        off = math.sin(math.pi * t) * bulge * length
        # Gentle wiggle so routes don't look like perfect arcs.
        off += math.sin(t * math.pi * 7) * 0.004 * length
        points.append((a[0] + dy * t + ny * off, a[1] + (dx * t + nx * off) / k))
    return points


def _route(path: list[LatLon]) -> ProviderRoute:
    cum = cumulative_miles(path)
    total = cum[-1]
    # Slower (35 mph) for the first and last 8% of the trip (metro areas), 58 mph otherwise.
    metro = min(total * 0.08, 25)
    elapsed = [0.0]
    for i in range(1, len(path)):
        mid = (cum[i] + cum[i - 1]) / 2
        mph = 35 if mid < metro or mid > total - metro else 58
        elapsed.append(elapsed[-1] + (cum[i] - cum[i - 1]) / mph * 3600)
    anchors = [(i, elapsed[i]) for i in range(10, len(path) - 1, 10)]
    return ProviderRoute(
        polyline=path,
        distance_m=total * 1.04 * METERS_PER_MILE,  # roads are a little longer than the line
        duration_s=elapsed[-1],
        traffic_delay_s=0,
        time_anchors=anchors,
    )


class DemoRouter:
    BULGES = (0.02, 0.14, -0.12)

    async def routes(
        self,
        waypoints: Sequence[LatLon],
        *,
        vehicle_weight_lbs: float,
        depart_at: datetime | None = None,
        max_alternatives: int = 0,
    ) -> list[ProviderRoute]:
        if len(waypoints) == 2:
            a, b = waypoints
            return [_route(_curve(a, b, bulge)) for bulge in self.BULGES[: max_alternatives + 1]]
        path: list[LatLon] = []
        for a, b in zip(waypoints, waypoints[1:], strict=False):
            path.extend(_curve(a, b, 0.0)[1 if path else 0 :])
        return [_route(path)]


# (start lat, start lon, start hour offset from today 00:00 UTC, radius mi, intensity)
STORMS = (
    (41.0, -108.0, 0, 160, 1.0),
    (36.5, -101.0, 10, 130, 0.8),
    (44.5, -98.0, 20, 180, 1.1),
    (33.0, -97.0, 30, 120, 0.9),
)
STORM_SPEED_MPH = 22  # eastward drift


def demo_weather(lat: float, lon: float, when: datetime) -> tuple[float, float, float, float]:
    """(wind mph, gust mph, rain in/hr, snow in/hr) at a place and time."""
    day0 = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    hours = (when - day0).total_seconds() / 3600
    wind, rain, snow = 8.0, 0.0, 0.0
    for s_lat, s_lon, s_start, radius, power in STORMS:
        age = (hours - s_start) % 60  # storms recur every 60 h so the demo never runs dry
        drift_deg = age * STORM_SPEED_MPH / (69.0 * math.cos(math.radians(s_lat)))
        d = haversine_mi((lat, lon), (s_lat, s_lon + drift_deg))
        strength = power * math.exp(-((d / radius) ** 2)) * min(1.0, age / 6)
        wind += 52 * strength
        if lat > 40:
            snow += 3.2 * strength
        else:
            rain += 1.2 * strength
    return wind, wind * 1.35, rain, snow


class DemoWeather:
    async def hourly(
        self, points: Sequence[LatLon], start: datetime, end: datetime
    ) -> list[HourlySeries]:
        t0, t1 = floor_hour(start), ceil_hour(end)
        times = []
        t = t0
        while t <= t1:
            times.append(t)
            t += timedelta(hours=1)
        out = []
        for lat, lon in points:
            # Precipitation is a preceding-hour total, like Open-Meteo: sample mid-hour.
            rows = [demo_weather(lat, lon, t) for t in times]
            precip = [demo_weather(lat, lon, t - timedelta(minutes=30)) for t in times]
            out.append(
                HourlySeries(
                    times=[int(t.timestamp()) for t in times],
                    wind_mph=[r[0] for r in rows],
                    gust_mph=[r[1] for r in rows],
                    rain_in=[p[2] for p in precip],
                    snow_in=[p[3] for p in precip],
                )
            )
        return out
