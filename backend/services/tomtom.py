"""TomTom adapter: truck routing (with alternatives) and place search.

Docs: https://developer.tomtom.com/routing-api/documentation
      https://developer.tomtom.com/search-api/documentation
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from urllib.parse import quote

import httpx

from domain.types import LatLon

from .errors import NoRouteFound, ProviderError, ProviderNotConfigured
from .http import get_json

PROVIDER = "TomTom"
BASE_URL = "https://api.tomtom.com"
LBS_PER_KG = 2.20462


@dataclass(frozen=True, slots=True)
class Place:
    label: str
    lat: float
    lon: float


@dataclass(frozen=True, slots=True)
class ProviderRoute:
    polyline: list[LatLon]
    distance_m: float
    duration_s: float
    traffic_delay_s: float
    time_anchors: list[tuple[int, float]]
    """(polyline index, seconds since departure) pairs from turn-by-turn guidance."""


def lbs_to_kg(lbs: float) -> int:
    return round(lbs / LBS_PER_KG)


def _clean_anchors(raw: list[tuple[int, float]], last_index: int) -> list[tuple[int, float]]:
    """Keep anchors that move strictly forward along the route and never back in time."""
    anchors: list[tuple[int, float]] = []
    for index, elapsed in sorted(raw):
        if not 0 < index < last_index:
            continue
        if anchors and (index <= anchors[-1][0] or elapsed < anchors[-1][1]):
            continue
        anchors.append((index, elapsed))
    return anchors


def parse_route(route: dict) -> ProviderRoute:
    """Convert one element of TomTom's ``routes`` array."""
    try:
        summary = route["summary"]
        polyline: list[LatLon] = []
        raw_anchors: list[tuple[int, float]] = []
        leg_time = 0.0
        for leg in route["legs"]:
            polyline.extend((p["latitude"], p["longitude"]) for p in leg["points"])
            # Leg boundaries are reliable anchors even without guidance.
            leg_time += leg["summary"]["travelTimeInSeconds"]
            raw_anchors.append((len(polyline) - 1, leg_time))
        for instruction in route.get("guidance", {}).get("instructions", []):
            if "pointIndex" in instruction and "travelTimeInSeconds" in instruction:
                raw_anchors.append((instruction["pointIndex"], instruction["travelTimeInSeconds"]))
        duration = float(summary["travelTimeInSeconds"])
        return ProviderRoute(
            polyline=polyline,
            distance_m=float(summary["lengthInMeters"]),
            duration_s=duration,
            traffic_delay_s=float(summary.get("trafficDelayInSeconds", 0)),
            time_anchors=_clean_anchors(raw_anchors, len(polyline) - 1),
        )
    except (KeyError, TypeError) as exc:
        raise ProviderError(PROVIDER, f"unexpected route format ({exc})") from exc


def _error_message(body: object) -> tuple[str | None, str]:
    """Extract (code, message) from TomTom's two error body formats."""
    if isinstance(body, dict):
        if detailed := body.get("detailedError"):
            return detailed.get("code"), detailed.get("message", "unknown error")
        if error := body.get("error"):
            if isinstance(error, dict):
                return None, error.get("description", "unknown error")
            return None, str(error)
        if "errorText" in body:
            return None, body["errorText"]
    return None, "unknown error"


class TomTomClient:
    def __init__(self, api_key: str, client: httpx.AsyncClient, base_url: str = BASE_URL):
        if not api_key:
            raise ProviderNotConfigured(PROVIDER, "TOMTOM_API_KEY is not set")
        self._key = api_key
        self._client = client
        self._base = base_url.rstrip("/")

    async def _get(self, path: str, params: dict) -> dict:
        status, body = await get_json(
            self._client, PROVIDER, f"{self._base}{path}", {"key": self._key, **params}
        )
        if status == 200 and isinstance(body, dict):
            return body
        code, message = _error_message(body)
        if status in (401, 403):
            raise ProviderNotConfigured(PROVIDER, "API key rejected", status)
        if code == "NO_ROUTE_FOUND" or "no route" in message.lower():
            raise NoRouteFound(PROVIDER, message, status)
        raise ProviderError(PROVIDER, message, status)

    async def routes(
        self,
        waypoints: Sequence[LatLon],
        *,
        vehicle_weight_lbs: float,
        depart_at: datetime | None = None,
        max_alternatives: int = 0,
    ) -> list[ProviderRoute]:
        """Truck routes through ``waypoints`` (origin, optional vias, destination).

        ``depart_at=None`` means "now". TomTom rejects departure times in the past.
        """
        if len(waypoints) < 2:
            raise ValueError("need at least origin and destination")
        locations = ":".join(f"{lat:.6f},{lon:.6f}" for lat, lon in waypoints)
        params: dict[str, object] = {
            "travelMode": "truck",
            "vehicleCommercial": "true",
            "vehicleWeight": lbs_to_kg(vehicle_weight_lbs),
            "routeType": "fastest",
            "traffic": "true",
            "instructionsType": "coded",
        }
        if depart_at is not None:
            params["departAt"] = depart_at.isoformat(timespec="seconds")
        if max_alternatives:
            params["maxAlternatives"] = max_alternatives

        body = await self._get(f"/routing/1/calculateRoute/{locations}/json", params)
        routes = [parse_route(r) for r in body.get("routes", [])]
        if not routes:
            raise NoRouteFound(PROVIDER, "no route returned")
        return routes

    async def search(self, query: str, limit: int = 5) -> list[Place]:
        """Typeahead search for addresses, cities and points of interest in North America."""
        query = query.strip()
        if not query:
            return []
        body = await self._get(
            f"/search/2/search/{quote(query, safe='')}.json",
            {"limit": limit, "typeahead": "true", "countrySet": "US,CA,MX"},
        )
        places = []
        for result in body.get("results", []):
            try:
                places.append(
                    Place(
                        label=result["address"]["freeformAddress"],
                        lat=result["position"]["lat"],
                        lon=result["position"]["lon"],
                    )
                )
            except KeyError:
                continue
        return places
