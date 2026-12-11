"""HTTP endpoints. Views only validate input, call services and shape output."""

from __future__ import annotations

import json
import logging

from django.conf import settings
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.template import TemplateDoesNotExist
from django.template.loader import render_to_string
from django.views.decorators.http import require_GET, require_POST

from services.errors import (
    NoRouteFound,
    ProviderError,
    ProviderNotConfigured,
    ProviderRateLimited,
    WeatherUnavailable,
)
from services.factory import providers
from services.heatmap import build_heatmap
from services.trip_planner import InvalidTrip, TripRequest

from .presenters import present_heatmap, present_places, present_plan
from .serializers import HeatmapRequestSerializer, PlanRequestSerializer

log = logging.getLogger(__name__)


def _error(status: int, detail: str, **extra) -> JsonResponse:
    return JsonResponse({"detail": detail, **extra}, status=status)


def _provider_error(exc: ProviderError) -> JsonResponse:
    """Map provider failures to responses the UI can explain to a driver."""
    if isinstance(exc, ProviderNotConfigured):
        log.error("Provider not configured: %s", exc)
        return _error(503, f"{exc.provider} is not configured on the server.")
    if isinstance(exc, ProviderRateLimited):
        return _error(503, f"{exc.provider} usage limit reached. Please try again later.")
    if isinstance(exc, NoRouteFound):
        return _error(422, "No truck route connects these places.")
    if isinstance(exc, WeatherUnavailable):
        return _error(422, f"Forecast unavailable for this trip: {exc.message}")
    log.warning("Provider error: %s", exc)
    return _error(502, f"{exc.provider} is unavailable right now. Please try again.")


def _json_body(request: HttpRequest) -> dict | None:
    try:
        body = json.loads(request.body or b"{}")
    except (ValueError, UnicodeDecodeError):
        return None
    return body if isinstance(body, dict) else None


@require_GET
def health(request: HttpRequest) -> JsonResponse:
    return JsonResponse(
        {
            "status": "ok",
            "demo": settings.DEMO_PROVIDERS,
            "providers": {"tomtom_configured": bool(settings.TOMTOM_API_KEY)},
        }
    )


@require_GET
async def geocode(request: HttpRequest) -> JsonResponse:
    query = request.GET.get("q", "").strip()
    if len(query) < 2:
        return JsonResponse(present_places([]))
    if len(query) > 200:
        return _error(400, "Query too long.")
    try:
        async with providers() as p:
            places = await p.geocoder.search(query, limit=6)
    except ProviderError as exc:
        return _provider_error(exc)
    return JsonResponse(present_places(places))


@require_POST
async def plan_trip(request: HttpRequest) -> JsonResponse:
    body = _json_body(request)
    if body is None:
        return _error(400, "Request body must be a JSON object.")
    serializer = PlanRequestSerializer(data=body)
    if not serializer.is_valid():
        return _error(400, "Invalid trip details.", errors=serializer.errors)
    data = serializer.validated_data
    trip = TripRequest(
        origin=(data["origin"]["lat"], data["origin"]["lon"]),
        destination=(data["destination"]["lat"], data["destination"]["lon"]),
        departure=data["departure"],
        load_lbs=data["load_lbs"],
        interval_mi=data["interval_mi"],
    )
    try:
        async with providers() as p:
            plan = await p.planner().plan(trip)
    except InvalidTrip as exc:
        return _error(400, str(exc))
    except ProviderError as exc:
        return _provider_error(exc)
    return JsonResponse(present_plan(plan, demo=settings.DEMO_PROVIDERS))


@require_POST
async def heatmap(request: HttpRequest) -> JsonResponse:
    body = _json_body(request)
    if body is None:
        return _error(400, "Request body must be a JSON object.")
    serializer = HeatmapRequestSerializer(data=body)
    if not serializer.is_valid():
        return _error(400, "Invalid heatmap request.", errors=serializer.errors)
    data = serializer.validated_data
    try:
        async with providers() as p:
            result = await build_heatmap(
                p.weather, data["paths"], data["start"], data["hours"], data["load_lbs"]
            )
    except ProviderError as exc:
        return _provider_error(exc)
    return JsonResponse(present_heatmap(result, demo=settings.DEMO_PROVIDERS))


def spa_index(request: HttpRequest) -> HttpResponse:
    """Serve the built React app's index.html (production single-service deploy)."""
    try:
        return HttpResponse(render_to_string("index.html", request=request))
    except TemplateDoesNotExist:
        return HttpResponse(
            "Frontend not built. Run the Vite dev server (npm run dev) or `npm run build`.",
            status=404,
            content_type="text/plain",
        )
