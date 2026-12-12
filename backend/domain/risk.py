from __future__ import annotations

from dataclasses import dataclass, field

from .types import RiskLevel, Weather

WIND_MODERATE_MPH = 25.0
WIND_HIGH_MPH = 35.0
WIND_SEVERE_MPH = 45.0
WIND_NO_TRAVEL_MPH = 55.0

RAIN_MODERATE_IN_HR = 0.10
RAIN_HIGH_IN_HR = 0.25
RAIN_SEVERE_IN_HR = 0.50
RAIN_NO_TRAVEL_IN_HR = 1.00

SNOW_MODERATE_IN_HR = 0.5
SNOW_HIGH_IN_HR = 1.0
SNOW_SEVERE_IN_HR = 2.0
SNOW_NO_TRAVEL_IN_HR = 3.0

HEAVY_LOAD_NO_TRAVEL_LBS = 30_000
HEAVY_LOAD_SEVERE_LBS = 40_000


def _band(value: float, moderate: float, high: float, severe: float) -> RiskLevel:
    if value >= severe:
        return RiskLevel.SEVERE
    if value >= high:
        return RiskLevel.HIGH
    if value >= moderate:
        return RiskLevel.MODERATE
    return RiskLevel.LOW


def classify_wind(wind_mph: float) -> RiskLevel:
    if wind_mph >= WIND_NO_TRAVEL_MPH:
        return RiskLevel.NO_TRAVEL
    return _band(wind_mph, WIND_MODERATE_MPH, WIND_HIGH_MPH, WIND_SEVERE_MPH)


def classify_rain(rain_in_hr: float) -> RiskLevel:
    if rain_in_hr > RAIN_NO_TRAVEL_IN_HR:
        return RiskLevel.NO_TRAVEL
    return _band(rain_in_hr, RAIN_MODERATE_IN_HR, RAIN_HIGH_IN_HR, RAIN_SEVERE_IN_HR)


def classify_snow(snow_in_hr: float) -> RiskLevel:
    if snow_in_hr > SNOW_NO_TRAVEL_IN_HR:
        return RiskLevel.NO_TRAVEL
    return _band(snow_in_hr, SNOW_MODERATE_IN_HR, SNOW_HIGH_IN_HR, SNOW_SEVERE_IN_HR)


def wind_level_for_load(wind_mph: float, load_lbs: float) -> tuple[RiskLevel, str | None]:
    base = classify_wind(wind_mph)
    if base is RiskLevel.SEVERE and load_lbs > HEAVY_LOAD_NO_TRAVEL_LBS:
        return RiskLevel.NO_TRAVEL, f"load over {HEAVY_LOAD_NO_TRAVEL_LBS:,} lb"
    if base is RiskLevel.HIGH and load_lbs > HEAVY_LOAD_SEVERE_LBS:
        return RiskLevel.SEVERE, f"load over {HEAVY_LOAD_SEVERE_LBS:,} lb"
    return base, None


@dataclass(frozen=True, slots=True)
class RiskAssessment:
    level: RiskLevel
    wind_level: RiskLevel
    rain_level: RiskLevel
    snow_level: RiskLevel
    drivers: list[str] = field(default_factory=list)


def assess(weather: Weather, load_lbs: float) -> RiskAssessment:
    if load_lbs < 0:
        raise ValueError("load_lbs must be non-negative")

    wind_level, load_rule = wind_level_for_load(weather.wind_mph, load_lbs)
    rain_level = classify_rain(weather.rain_in_hr)
    snow_level = classify_snow(weather.snow_in_hr)

    wind_text = f"Wind {weather.wind_mph:.0f} mph: {wind_level.label}"
    if load_rule:
        base = classify_wind(weather.wind_mph)
        wind_text = (
            f"Wind {weather.wind_mph:.0f} mph ({base.label}) with {load_rule}: {wind_level.label}"
        )

    factors = [
        (wind_level, wind_text),
        (rain_level, f"Rain {weather.rain_in_hr:.2f} in/hr: {rain_level.label}"),
        (snow_level, f"Snow {weather.snow_in_hr:.2f} in/hr: {snow_level.label}"),
    ]
    worst_first = sorted(factors, key=lambda f: -f[0])
    drivers = [text for level, text in worst_first if level > RiskLevel.LOW]

    return RiskAssessment(
        level=max(wind_level, rain_level, snow_level),
        wind_level=wind_level,
        rain_level=rain_level,
        snow_level=snow_level,
        drivers=drivers,
    )
