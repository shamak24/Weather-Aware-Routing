from datetime import UTC, datetime, timedelta

import pytest
from django.test import Client

from services.errors import NoRouteFound, ProviderRateLimited

DENVER = {"lat": 39.7392, "lon": -104.9903, "label": "Denver, CO"}
CHICAGO = {"lat": 41.8781, "lon": -87.6298, "label": "Chicago, IL"}


@pytest.fixture
def demo(settings):
    settings.DEMO_PROVIDERS = True


def soon(hours=1):
    return (datetime.now(UTC) + timedelta(hours=hours)).isoformat()


def plan_body(**overrides):
    return {
        "origin": DENVER,
        "destination": CHICAGO,
        "departure": soon(),
        "load_lbs": 42_000,
        "interval_mi": 25,
    } | overrides


def post(path, body):
    return Client().post(path, body, content_type="application/json")


def test_plan_returns_three_scored_routes(demo):
    response = post("/api/trips/plan", plan_body())

    assert response.status_code == 200
    data = response.json()
    assert data["demo"] is True
    assert [r["id"] for r in data["routes"]] == ["A", "B", "C"]
    rec = data["recommendation"]
    assert sorted(rec["ranking"]) == ["A", "B", "C"]
    assert rec["reason"]
    for route in data["routes"]:
        miles = route["summary"]["miles_by_level"]
        assert set(miles) == {"low", "moderate", "high", "severe", "no_travel"}
        assert sum(miles.values()) == pytest.approx(route["distance_mi"], abs=0.5)
        cps = route["checkpoints"]
        assert cps[0]["mile"] == 0
        assert cps[-1]["mile"] == pytest.approx(route["distance_mi"], abs=0.1)
        assert len(route["segments"]) == len(cps) - 1
        # Segments join up and use [lon, lat] order.
        first = route["segments"][0]["path"][0]
        assert first == pytest.approx([DENVER["lon"], DENVER["lat"]], abs=1e-3)
        assert cps[1]["mile"] == pytest.approx(25, abs=0.1)


@pytest.mark.parametrize(
    "overrides",
    [
        {"interval_mi": 15},
        {"load_lbs": 90_000},
        {"departure": "2026-12-12T06:00:00"},  # no timezone
        {"origin": {"lat": 200, "lon": 0}},
    ],
)
def test_plan_validation_errors(demo, overrides):
    response = post("/api/trips/plan", plan_body(**overrides))

    assert response.status_code == 400
    assert "errors" in response.json()


def test_plan_rejects_departure_too_far_ahead(demo):
    response = post("/api/trips/plan", plan_body(departure=soon(hours=24 * 9)))

    assert response.status_code == 400
    assert "7 days" in response.json()["detail"]


def test_plan_rejects_non_json(demo):
    response = Client().post("/api/trips/plan", "nope", content_type="application/json")
    assert response.status_code == 400


def test_plan_requires_post():
    assert Client().get("/api/trips/plan").status_code == 405


def test_missing_tomtom_key_is_a_503(settings):
    settings.DEMO_PROVIDERS = False
    settings.TOMTOM_API_KEY = ""

    response = post("/api/trips/plan", plan_body())

    assert response.status_code == 503
    assert "not configured" in response.json()["detail"]


@pytest.mark.parametrize(
    ("exc", "status"),
    [
        (ProviderRateLimited("TomTom", "quota"), 503),
        (NoRouteFound("TomTom", "none"), 422),
    ],
)
def test_provider_errors_are_mapped(demo, monkeypatch, exc, status):
    async def boom(*args, **kwargs):
        raise exc

    monkeypatch.setattr("services.demo.DemoRouter.routes", boom)

    assert post("/api/trips/plan", plan_body()).status_code == status


def test_geocode(demo):
    data = Client().get("/api/geocode", {"q": "den"}).json()

    assert data["results"][0]["label"] == "Denver, CO"


def test_geocode_short_query_returns_nothing(demo):
    assert Client().get("/api/geocode", {"q": "d"}).json() == {"results": []}


def test_heatmap_returns_hour_major_grid(demo):
    paths = [[[39.74, -104.99], [40.5, -100.0], [41.88, -87.63]]]
    response = post(
        "/api/heatmap", {"paths": paths, "start": soon(), "hours": 6, "load_lbs": 42_000}
    )

    assert response.status_code == 200
    data = response.json()
    n = len(data["points"])
    assert 0 < n <= 350
    assert len(data["times"]) == 7
    for values in data["values"].values():
        assert len(values) == 7 * n
    assert set(data["values"]["risk"]) <= {0, 1, 2, 3, 4}


def test_heatmap_validation(demo):
    response = post(
        "/api/heatmap", {"paths": [[[0, 0]]], "start": soon(), "hours": 99, "load_lbs": 1}
    )

    assert response.status_code == 400
    assert {"paths", "hours"} <= set(response.json()["errors"])
