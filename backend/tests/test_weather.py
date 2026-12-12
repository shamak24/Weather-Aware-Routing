import asyncio
from datetime import UTC, datetime, timedelta

import httpx
import pytest
import respx
from django.core.cache import cache

from services.errors import ProviderError, WeatherUnavailable
from services.weather import HourlySeries, OpenMeteoClient, snap
from tests.conftest import http_client

URL = "https://api.open-meteo.com/v1/forecast"
T0 = datetime(2026, 12, 12, 6, 0, tzinfo=UTC)
H = 3600


def series(wind, rain=None, snow=None, gust=None):
    n = len(wind)
    return HourlySeries(
        times=[int(T0.timestamp()) + i * H for i in range(n)],
        wind_mph=wind,
        gust_mph=gust or [None] * n,
        rain_in=rain or [0.0] * n,
        snow_in=snow or [0.0] * n,
    )


def location_payload(n=3, wind=10.0, rain=0.1, showers=0.05, snow=0.0):
    return {
        "hourly": {
            "time": [int(T0.timestamp()) + i * H for i in range(n)],
            "wind_speed_10m": [wind] * n,
            "wind_gusts_10m": [wind + 10] * n,
            "rain": [rain] * n,
            "showers": [showers] * n,
            "snowfall": [snow] * n,
        }
    }


@pytest.fixture(autouse=True)
def _clear_cache():
    cache.clear()


def make_client(**kwargs):
    return OpenMeteoClient(http_client(), URL, cache=cache, **kwargs)


def test_wind_is_interpolated_linearly():
    s = series(wind=[10, 30, 30])

    assert s.at(T0 + timedelta(minutes=30)).wind_mph == pytest.approx(20)


def test_precipitation_uses_the_hour_being_driven_through():
    s = series(wind=[0, 0, 0], rain=[0.0, 0.4, 0.0])

    assert s.at(T0 + timedelta(minutes=30)).rain_in_hr == pytest.approx(0.4)
    assert s.at(T0 + timedelta(minutes=90)).rain_in_hr == pytest.approx(0.0)


def test_missing_neighbour_falls_back_to_the_other_value():
    s = series(wind=[10, None, 10], gust=[None, None, None])

    w = s.at(T0 + timedelta(minutes=15))
    assert w.wind_mph == 10
    assert w.gust_mph is None


def test_time_outside_window_is_unavailable():
    with pytest.raises(WeatherUnavailable):
        series(wind=[1, 2]).at(T0 + timedelta(hours=5))


def test_snap_rounds_to_grid():
    assert snap((39.7392, -104.9903)) == (39.75, -105.0)


@respx.mock
def test_batches_dedupes_and_sums_rain_with_showers():
    def respond(request):
        n = len(request.url.params["latitude"].split(","))
        return httpx.Response(200, json=[location_payload() for _ in range(n)])

    route = respx.get(URL).mock(side_effect=respond)
    points = [(39.74, -104.99), (39.76, -105.01), (40.5, -100.0), (41.0, -95.0)]

    result = asyncio.run(make_client(batch_size=2).hourly(points, T0, T0 + timedelta(hours=1)))

    assert route.call_count == 2
    assert result[0] is result[1]
    assert result[0].rain_in[0] == pytest.approx(0.15)
    params = route.calls[0].request.url.params
    assert params["wind_speed_unit"] == "mph"
    assert params["precipitation_unit"] == "inch"
    assert params["start_hour"] == "2026-12-12T06:00"
    assert params["end_hour"] == "2026-12-12T07:00"


@respx.mock
def test_cached_points_are_not_refetched():
    route = respx.get(URL).respond(json=location_payload())
    client = make_client()
    window = (T0, T0 + timedelta(minutes=90))

    first = asyncio.run(client.hourly([(35.0, -90.0)], *window))
    second = asyncio.run(client.hourly([(35.01, -90.01)], *window))

    assert route.call_count == 1
    assert first[0].times == second[0].times


@pytest.mark.parametrize(("status", "error"), [(400, WeatherUnavailable), (500, ProviderError)])
@respx.mock
def test_errors_are_mapped(status, error):
    respx.get(URL).respond(status, json={"error": True, "reason": "out of range"})

    with pytest.raises(error):
        asyncio.run(make_client().hourly([(35, -90)], T0, T0 + timedelta(hours=1)))


@respx.mock
def test_api_key_is_sent_when_configured():
    route = respx.get(URL).respond(json=location_payload())

    asyncio.run(make_client(api_key="k").hourly([(35, -90)], T0, T0 + timedelta(hours=1)))

    assert route.calls.last.request.url.params["apikey"] == "k"


@respx.mock
def test_transient_overload_is_retried_once(monkeypatch):
    monkeypatch.setattr("services.http.RETRY_DELAY_S", 0)
    route = respx.get(URL).mock(
        side_effect=[
            httpx.Response(503, json={"error": True, "reason": "The service is overloaded"}),
            httpx.Response(200, json=location_payload()),
        ]
    )

    result = asyncio.run(make_client().hourly([(35, -90)], T0, T0 + timedelta(hours=1)))

    assert route.call_count == 2
    assert len(result) == 1


@respx.mock
def test_persistent_overload_is_reported(monkeypatch):
    monkeypatch.setattr("services.http.RETRY_DELAY_S", 0)
    route = respx.get(URL).respond(503, json={"error": True, "reason": "The service is overloaded"})

    with pytest.raises(ProviderError, match="overloaded"):
        asyncio.run(make_client().hourly([(35, -90)], T0, T0 + timedelta(hours=1)))
    assert route.call_count == 2
