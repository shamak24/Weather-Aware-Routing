import asyncio
from datetime import UTC, datetime, timedelta

import pytest
import respx
from django.core.cache import cache

from services.errors import ProviderError, ProviderRateLimited
from services.fallback_weather import FallbackWeather
from services.met_norway import BASE_URL, MetNorwayClient, parse_forecast
from services.weather import HourlySeries
from tests.conftest import http_client

T0 = datetime(2026, 12, 12, 6, 0, tzinfo=UTC)


def iso(t: datetime) -> str:
    return t.strftime("%Y-%m-%dT%H:%M:%SZ")


def entry(t, wind_ms, temp_c, precip_mm=None, hours=1):
    data = {"instant": {"details": {"wind_speed": wind_ms, "air_temperature": temp_c}}}
    if precip_mm is not None:
        data[f"next_{hours}_hours"] = {"details": {"precipitation_amount": precip_mm}}
    return {"time": iso(t), "data": data}


def payload(*entries):
    return {"properties": {"timeseries": list(entries)}}


@pytest.fixture(autouse=True)
def _clear_cache():
    cache.clear()


def test_units_are_converted_and_wind_interpolated():
    series = parse_forecast(
        payload(entry(T0, 10, 15, 0), entry(T0 + timedelta(hours=1), 20, 15, 0))
    )

    assert series.at(T0).wind_mph == pytest.approx(22.37, abs=0.01)
    assert series.at(T0 + timedelta(minutes=30)).wind_mph == pytest.approx(33.55, abs=0.01)


def test_forward_looking_precipitation_lands_in_the_hour_it_falls():
    series = parse_forecast(
        payload(
            entry(T0, 2, 15, 6.35),
            entry(T0 + timedelta(hours=1), 2, 15, 0),
            entry(T0 + timedelta(hours=2), 2, 15, 0),
        )
    )

    assert series.at(T0 + timedelta(minutes=30)).rain_in_hr == pytest.approx(0.25)
    assert series.at(T0 + timedelta(minutes=90)).rain_in_hr == pytest.approx(0.0)


def test_cold_precipitation_becomes_snow_at_ten_to_one():
    series = parse_forecast(
        payload(entry(T0, 2, -3, 2.54), entry(T0 + timedelta(hours=1), 2, -3, 0))
    )

    w = series.at(T0 + timedelta(minutes=30))
    assert w.snow_in_hr == pytest.approx(1.0)
    assert w.rain_in_hr == 0


def test_six_hour_blocks_are_spread_evenly():
    series = parse_forecast(
        payload(entry(T0, 2, 10, 6.0 * 25.4 / 10, hours=6), entry(T0 + timedelta(hours=6), 2, 10))
    )

    for h in range(6):
        assert series.at(T0 + timedelta(hours=h, minutes=30)).rain_in_hr == pytest.approx(0.1)


def test_malformed_payload_is_a_provider_error():
    with pytest.raises(ProviderError):
        parse_forecast({"properties": {}})


def client(**kwargs):
    return MetNorwayClient(
        http_client(), user_agent="test-agent/1.0", cache=cache, max_per_second=1000, **kwargs
    )


SAMPLE = payload(entry(T0, 5, 10, 0), entry(T0 + timedelta(hours=1), 5, 10, 0))


@respx.mock
def test_requests_identify_the_app_and_dedupe_points():
    route = respx.get(BASE_URL).respond(json=SAMPLE)
    points = [(39.74, -104.99), (39.76, -105.01), (41.0, -95.0)]

    result = asyncio.run(client().hourly(points, T0, T0 + timedelta(hours=1)))

    assert len(result) == 3 and result[0] is result[1]
    assert route.call_count == 2
    request = route.calls[0].request
    assert request.headers["User-Agent"] == "test-agent/1.0"
    assert request.url.params["lat"] == "39.7500"


@respx.mock
def test_cached_points_are_not_refetched():
    route = respx.get(BASE_URL).respond(json=SAMPLE)
    c = client()

    asyncio.run(c.hourly([(35.0, -90.0)], T0, T0 + timedelta(hours=1)))
    asyncio.run(c.hourly([(35.01, -90.01)], T0, T0 + timedelta(hours=1)))

    assert route.call_count == 1


@pytest.mark.parametrize(("status", "error"), [(429, ProviderRateLimited), (403, ProviderError)])
@respx.mock
def test_errors_are_mapped(status, error):
    respx.get(BASE_URL).respond(status, json={})

    with pytest.raises(error):
        asyncio.run(client().hourly([(35, -90)], T0, T0 + timedelta(hours=1)))


class StubWeather:
    def __init__(self, result=None, error=None):
        self.result, self.error, self.calls = result, error, 0

    async def hourly(self, points, start, end):
        self.calls += 1
        if self.error:
            raise self.error
        return self.result


def series():
    return HourlySeries(
        times=[0, 3600], wind_mph=[1, 1], gust_mph=[None, None], rain_in=[0, 0], snow_in=[0, 0]
    )


def test_fallback_is_used_when_primary_is_rate_limited():
    primary = StubWeather(error=ProviderRateLimited("Open-Meteo", "limit"))
    fallback = StubWeather(result=[series()])

    out = asyncio.run(FallbackWeather(primary, fallback).hourly([(0, 0)], T0, T0))

    assert out == fallback.result and fallback.calls == 1


def test_fallback_is_not_called_when_primary_succeeds():
    primary = StubWeather(result=[series()])
    fallback = StubWeather(result=[])

    asyncio.run(FallbackWeather(primary, fallback).hourly([(0, 0)], T0, T0))

    assert fallback.calls == 0


def test_fallback_failure_is_reported():
    primary = StubWeather(error=ProviderError("Open-Meteo", "The service is overloaded", 503))
    fallback = StubWeather(error=ProviderRateLimited("MET Norway", "limit"))

    with pytest.raises(ProviderRateLimited):
        asyncio.run(FallbackWeather(primary, fallback).hourly([(0, 0)], T0, T0))
