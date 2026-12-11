"""Weather risk classification for a single checkpoint.

Thresholds come from the assessment brief. The brief's table shares values at
the edges of neighbouring bands (e.g. rain "0.10–0.25" and "0.25–0.50"), so we
resolve every edge explicitly:

* Each band includes its lower bound: 0.25 in/hr rain is High, 35 mph is High.
* The table states the top of the scale explicitly ("≥55 mph", ">1.00 in/hr",
  ">3.0 in/hr"), so those exact values are honoured: 55 mph is No Travel,
  but exactly 1.00 in/hr rain and 3.0 in/hr snow are still Severe.

Load rules only ever raise the wind level, never lower it. The checkpoint's
level is the worst of wind (after load rules), rain and snow.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from .types import RiskLevel, Weather

# Lower bounds (inclusive) for Moderate, High, Severe.
WIND_MODERATE_MPH = 25.0
WIND_HIGH_MPH = 35.0
WIND_SEVERE_MPH = 45.0
WIND_NO_TRAVEL_MPH = 55.0  # inclusive: ">= 55 mph"

RAIN_MODERATE_IN_HR = 0.10
RAIN_HIGH_IN_HR = 0.25
RAIN_SEVERE_IN_HR = 0.50
RAIN_NO_TRAVEL_IN_HR = 1.00  # exclusive: "> 1.00 in/hr"

SNOW_MODERATE_IN_HR = 0.5
SNOW_HIGH_IN_HR = 1.0
SNOW_SEVERE_IN_HR = 2.0
SNOW_NO_TRAVEL_IN_HR = 3.0  # exclusive: "> 3.0 in/hr"

# Load rules (load strictly greater than the limit triggers the rule).
HEAVY_LOAD_NO_TRAVEL_LBS = 30_000  # 45–54 mph + > 30,000 lb -> No Travel
HEAVY_LOAD_SEVERE_LBS = 40_000  # 35–44 mph + > 40,000 lb -> Severe


def _band(value: float, moderate: float, high: float, severe: float) -> RiskLevel:
    if value >= severe:
        return RiskLevel.SEVERE
    if value >= high:
        return RiskLevel.HIGH
    if value >= moderate:
        return RiskLevel.MODERATE
    return RiskLevel.LOW


def classify_wind(wind_mph: float) -> RiskLevel:
    """Wind level from the threshold table alone (no load rules)."""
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
    """Wind level after load rules, plus the rule that fired (if any raised the level)."""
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
    """Human-readable reasons for every factor above Low, worst first."""


def assess(weather: Weather, load_lbs: float) -> RiskAssessment:
    """Classify one checkpoint's weather for a truck carrying ``load_lbs``."""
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
