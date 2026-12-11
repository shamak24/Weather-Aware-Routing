"""Corridor weather heatmap: hourly values for a grid of points around the routes."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from domain.heatmap import corridor_grid
from domain.risk import assess
from domain.types import LatLon

from .trip_planner import WeatherSource
from .weather import floor_hour


@dataclass(frozen=True, slots=True)
class Heatmap:
    start: datetime
    times: list[datetime]
    points: list[LatLon]
    spacing_mi: float
    cell_deg: tuple[float, float]  # (lat, lon) size of one grid cell
    # Flat, hour-major arrays: value for point i at hour h is at index h * len(points) + i.
    risk: list[int]
    wind_level: list[int]  # after load rules
    rain_level: list[int]
    snow_level: list[int]
    wind_mph: list[float]
    rain_in_hr: list[float]
    snow_in_hr: list[float]


async def build_heatmap(
    weather: WeatherSource,
    paths: Sequence[Sequence[LatLon]],
    start: datetime,
    hours: int,
    load_lbs: float,
) -> Heatmap:
    grid = corridor_grid(paths)
    t0 = floor_hour(start)
    times = [t0 + timedelta(hours=h) for h in range(hours + 1)]
    series = await weather.hourly(grid.points, times[0], times[-1])

    risk: list[int] = []
    wind_level: list[int] = []
    rain_level: list[int] = []
    snow_level: list[int] = []
    wind: list[float] = []
    rain: list[float] = []
    snow: list[float] = []
    for t in times:
        for s in series:
            w = s.at(t)
            a = assess(w, load_lbs)
            risk.append(int(a.level))
            wind_level.append(int(a.wind_level))
            rain_level.append(int(a.rain_level))
            snow_level.append(int(a.snow_level))
            wind.append(round(w.wind_mph, 1))
            rain.append(round(w.rain_in_hr, 3))
            snow.append(round(w.snow_in_hr, 2))

    return Heatmap(
        start=t0,
        times=times,
        points=grid.points,
        spacing_mi=grid.spacing_mi,
        cell_deg=(grid.cell_lat_deg, grid.cell_lon_deg),
        risk=risk,
        wind_level=wind_level,
        rain_level=rain_level,
        snow_level=snow_level,
        wind_mph=wind,
        rain_in_hr=rain,
        snow_in_hr=snow,
    )
