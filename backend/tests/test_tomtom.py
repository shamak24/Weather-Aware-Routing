import asyncio
from datetime import UTC, datetime

import pytest
import respx

from services.errors import NoRouteFound, ProviderNotConfigured, ProviderRateLimited
from services.tomtom import TomTomClient, lbs_to_kg, parse_route
from tests.conftest import http_client

ROUTE_URL = "https://api.tomtom.com/routing/1/calculateRoute/"


def pt(lat, lon):
    return {"latitude": lat, "longitude": lon}


def tomtom_route(*legs, length=100_000, time=3600, delay=120, instructions=()):
    return {
        "summary": {
            "lengthInMeters": length,
            "travelTimeInSeconds": time,
            "trafficDelayInSeconds": delay,
        },
        "legs": [
            {"summary": {"travelTimeInSeconds": leg_time}, "points": points}
            for leg_time, points in legs
        ],
        "guidance": {"instructions": list(instructions)},
    }


def run(coro):
    return asyncio.run(coro)


def client():
    return TomTomClient("test-key", http_client())


def test_parse_route_merges_legs_and_collects_time_anchors():
    raw = tomtom_route(
        (1000, [pt(0, 0), pt(0, 1), pt(0, 2)]),
        (2600, [pt(0, 2), pt(0, 3)]),
        time=3600,
        instructions=[
            {"pointIndex": 0, "travelTimeInSeconds": 0},
            {"pointIndex": 1, "travelTimeInSeconds": 400},
            {"pointIndex": 4, "travelTimeInSeconds": 3600},
        ],
    )

    route = parse_route(raw)

    assert route.polyline == [(0, 0), (0, 1), (0, 2), (0, 2), (0, 3)]
    assert route.distance_m == 100_000
    assert route.duration_s == 3600
    assert route.traffic_delay_s == 120
    assert route.time_anchors == [(1, 400), (2, 1000)]


def test_parse_route_drops_anchors_that_go_back_in_time():
    raw = tomtom_route(
        (3600, [pt(0, 0), pt(0, 1), pt(0, 2), pt(0, 3)]),
        instructions=[
            {"pointIndex": 1, "travelTimeInSeconds": 900},
            {"pointIndex": 2, "travelTimeInSeconds": 800},
        ],
    )

    assert parse_route(raw).time_anchors == [(1, 900)]


@respx.mock
def test_routes_sends_truck_parameters():
    rt = respx.get(url__startswith=ROUTE_URL).respond(
        json={"routes": [tomtom_route((3600, [pt(0, 0), pt(0, 1)]))]}
    )
    depart = datetime(2026, 12, 12, 6, 0, tzinfo=UTC)

    routes = run(
        client().routes(
            [(39.7, -104.9), (41.8, -87.6)],
            vehicle_weight_lbs=75_000,
            depart_at=depart,
            max_alternatives=2,
        )
    )

    assert len(routes) == 1
    request = rt.calls.last.request
    assert "39.700000,-104.900000:41.800000,-87.600000/json" in request.url.path
    params = request.url.params
    assert params["travelMode"] == "truck"
    assert params["vehicleWeight"] == str(lbs_to_kg(75_000)) == "34019"
    assert params["maxAlternatives"] == "2"
    assert params["departAt"] == "2026-12-12T06:00:00+00:00"
    assert params["key"] == "test-key"


@respx.mock
def test_omits_depart_at_and_alternatives_when_not_requested():
    rt = respx.get(url__startswith=ROUTE_URL).respond(
        json={"routes": [tomtom_route((60, [pt(0, 0), pt(0, 1)]))]}
    )

    run(client().routes([(0, 0), (0, 1)], vehicle_weight_lbs=40_000))

    params = rt.calls.last.request.url.params
    assert "departAt" not in params
    assert "maxAlternatives" not in params


@pytest.mark.parametrize(
    ("status", "body", "error"),
    [
        (400, {"detailedError": {"code": "NO_ROUTE_FOUND", "message": "x"}}, NoRouteFound),
        (200, {"routes": []}, NoRouteFound),
        (
            403,
            {"detailedError": {"code": "FORBIDDEN", "message": "bad key"}},
            ProviderNotConfigured,
        ),
        (429, {"error": "slow down"}, ProviderRateLimited),
    ],
)
@respx.mock
def test_route_errors_are_mapped(status, body, error):
    respx.get(url__startswith=ROUTE_URL).respond(status, json=body)

    with pytest.raises(error):
        run(client().routes([(0, 0), (0, 1)], vehicle_weight_lbs=1))


def test_missing_key_is_reported():
    with pytest.raises(ProviderNotConfigured):
        TomTomClient("", http_client())


@respx.mock
def test_search_encodes_query_and_parses_places():
    rt = respx.get(url__startswith="https://api.tomtom.com/search/2/search/").respond(
        json={
            "results": [
                {
                    "address": {"freeformAddress": "Denver, CO"},
                    "position": {"lat": 39.74, "lon": -104.99},
                },
                {"address": {}, "position": {"lat": 0, "lon": 0}},
            ]
        }
    )

    places = run(client().search("Denver, CO"))

    assert [(p.label, p.lat, p.lon) for p in places] == [("Denver, CO", 39.74, -104.99)]
    assert rt.calls.last.request.url.raw_path.startswith(b"/search/2/search/Denver%2C%20CO.json")


def test_blank_search_makes_no_request():
    assert run(client().search("   ")) == []


@respx.mock
def test_search_is_not_limited_to_any_country():
    rt = respx.get(url__startswith="https://api.tomtom.com/search/2/search/").respond(
        json={"results": []}
    )

    run(client().search("Patna"))

    assert "countrySet" not in rt.calls.last.request.url.params


@respx.mock
def test_search_drops_duplicate_places():
    same = {
        "address": {"freeformAddress": "New Delhi, Delhi"},
        "position": {"lat": 28.6324, "lon": 77.2188},
    }
    respx.get(url__startswith="https://api.tomtom.com/search/2/search/").respond(
        json={"results": [same, same]}
    )

    assert len(run(client().search("New Delhi"))) == 1
