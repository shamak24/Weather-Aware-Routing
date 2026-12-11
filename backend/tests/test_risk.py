import pytest

from domain.risk import assess, classify_rain, classify_snow, classify_wind, wind_level_for_load
from domain.types import RiskLevel as R
from domain.types import Weather

L, M, H, S, NT = R.LOW, R.MODERATE, R.HIGH, R.SEVERE, R.NO_TRAVEL


@pytest.mark.parametrize(
    ("mph", "expected"),
    [
        (0, L),
        (24.9, L),
        (25, M),
        (34, M),
        (34.9, M),
        (35, H),
        (44.9, H),
        (45, S),
        (54.9, S),
        (55, NT),
        (80, NT),
    ],
)
def test_wind_bands(mph, expected):
    assert classify_wind(mph) is expected


@pytest.mark.parametrize(
    ("rate", "expected"),
    [
        (0, L),
        (0.099, L),
        (0.10, M),
        (0.249, M),
        (0.25, H),
        (0.499, H),
        (0.50, S),
        (1.00, S),
        (1.001, NT),
    ],
)
def test_rain_bands(rate, expected):
    assert classify_rain(rate) is expected


@pytest.mark.parametrize(
    ("rate", "expected"),
    [
        (0, L),
        (0.49, L),
        (0.5, M),
        (0.99, M),
        (1.0, H),
        (1.99, H),
        (2.0, S),
        (3.0, S),
        (3.01, NT),
    ],
)
def test_snow_bands(rate, expected):
    assert classify_snow(rate) is expected


@pytest.mark.parametrize(
    ("mph", "load", "expected"),
    [
        # >= 55 mph is No Travel for any load
        (55, 0, NT),
        (60, 10_000, NT),
        # 45–54 mph: No Travel only when load > 30,000 lb
        (45, 30_000, S),
        (45, 30_001, NT),
        (54.9, 45_000, NT),
        # 35–44 mph: Severe only when load > 40,000 lb
        (35, 40_000, H),
        (35, 40_001, S),
        (44.9, 80_000, S),
        # Below 35 mph the load never matters
        (34.9, 80_000, M),
        (10, 80_000, L),
    ],
)
def test_load_rules(mph, load, expected):
    level, _ = wind_level_for_load(mph, load)
    assert level is expected


def test_checkpoint_takes_worst_factor():
    result = assess(Weather(wind_mph=20, rain_in_hr=0.3, snow_in_hr=0.6), load_lbs=10_000)

    assert result.level is H
    assert (result.wind_level, result.rain_level, result.snow_level) == (L, H, M)


def test_load_rule_can_make_wind_the_worst_factor():
    result = assess(Weather(wind_mph=40, rain_in_hr=0.3, snow_in_hr=0), load_lbs=42_000)

    assert result.level is S
    assert result.drivers[0] == "Wind 40 mph (High) with load over 40,000 lb: Severe"
    assert result.drivers[1] == "Rain 0.30 in/hr: High"


def test_calm_weather_has_no_drivers():
    result = assess(Weather(wind_mph=5, rain_in_hr=0, snow_in_hr=0), load_lbs=20_000)

    assert result.level is L
    assert result.drivers == []


def test_negative_load_rejected():
    with pytest.raises(ValueError):
        assess(Weather(wind_mph=5, rain_in_hr=0, snow_in_hr=0), load_lbs=-1)
