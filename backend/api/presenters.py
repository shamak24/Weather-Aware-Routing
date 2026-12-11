"""Shape domain results into JSON for the frontend.

Coordinates go out as [lon, lat] (GeoJSON / deck.gl order).
"""

from __future__ import annotations

from domain.geo import cumulative_miles, simplify
from domain.sampling import sub_path
from domain.types import RiskLevel
from services.heatmap import Heatmap
from services.tomtom import Place
from services.trip_planner import PlannedCheckpoint, PlannedRoute, TripPlan

# ~30 m: invisible at map zoom levels, removes most of a dense route's vertices.
DISPLAY_TOLERANCE_DEG = 0.0003


def _lonlat(points) -> list[list[float]]:
    return [[round(lon, 5), round(lat, 5)] for lat, lon in points]


def _checkpoint(cp: PlannedCheckpoint) -> dict:
    pos, w, a = cp.position, cp.weather, cp.assessment
    return {
        "mile": round(pos.mile, 2),
        "lat": round(pos.lat, 5),
        "lon": round(pos.lon, 5),
        "eta": pos.eta.isoformat(),
        "elapsed_s": round(pos.elapsed_s),
        "level": a.level.key,
        "weather": {
            "wind_mph": round(w.wind_mph, 1),
            "gust_mph": None if w.gust_mph is None else round(w.gust_mph, 1),
            "rain_in_hr": round(w.rain_in_hr, 3),
            "snow_in_hr": round(w.snow_in_hr, 2),
        },
        "factors": {
            "wind": a.wind_level.key,
            "rain": a.rain_level.key,
            "snow": a.snow_level.key,
        },
        "drivers": a.drivers,
    }


def _segments(route: PlannedRoute) -> list[dict]:
    """Route split at checkpoints; each stretch carries the level used for scoring."""
    cum = cumulative_miles(route.polyline)
    scale = route.distance_mi / cum[-1] if cum[-1] > 0 else 1.0
    segments = []
    for a, b in zip(route.checkpoints, route.checkpoints[1:], strict=False):
        start, end = a.position.mile, b.position.mile
        path = sub_path(route.polyline, cum, start / scale, end / scale)
        segments.append(
            {
                "from_mile": round(start, 2),
                "to_mile": round(end, 2),
                "level": max(a.assessment.level, b.assessment.level).key,
                "path": _lonlat(simplify(path, DISPLAY_TOLERANCE_DEG)),
            }
        )
    return segments


def _route(route: PlannedRoute, rank: int) -> dict:
    risk = route.risk
    return {
        "id": route.id,
        "name": route.name,
        "rank": rank,
        "distance_mi": round(route.distance_mi, 1),
        "duration_s": round(route.duration_s),
        "traffic_delay_s": round(route.traffic_delay_s),
        "departure": route.checkpoints[0].position.eta.isoformat(),
        "arrival": route.arrival.isoformat(),
        "summary": {
            "miles_by_level": {lvl.key: round(risk.miles(lvl), 1) for lvl in RiskLevel},
            "avg_risk": round(risk.avg_risk, 3),
            "max_level": risk.max_level.key,
        },
        "segments": _segments(route),
        "checkpoints": [_checkpoint(c) for c in route.checkpoints],
    }


def present_plan(plan: TripPlan, *, demo: bool) -> dict:
    rec = plan.recommendation
    ranks = {rid: i + 1 for i, rid in enumerate(rec.ranking)}
    req = plan.request
    return {
        "demo": demo,
        "request": {
            "departure": req.departure.isoformat(),
            "load_lbs": req.load_lbs,
            "interval_mi": req.interval_mi,
        },
        "recommendation": {
            "route_id": rec.recommended_id,
            "ranking": rec.ranking,
            "reason": rec.reason,
            "all_routes_blocked": rec.all_routes_blocked,
        },
        "routes": [_route(r, ranks[r.id]) for r in plan.routes],
    }


def present_places(places: list[Place]) -> dict:
    return {"results": [{"label": p.label, "lat": p.lat, "lon": p.lon} for p in places]}


def present_heatmap(heatmap: Heatmap, *, demo: bool) -> dict:
    return {
        "demo": demo,
        "start": heatmap.start.isoformat(),
        "times": [t.isoformat() for t in heatmap.times],
        "spacing_mi": round(heatmap.spacing_mi, 1),
        "cell_deg": {"lat": round(heatmap.cell_deg[0], 6), "lon": round(heatmap.cell_deg[1], 6)},
        "points": _lonlat(heatmap.points),
        "values": {
            "risk": heatmap.risk,
            "wind_level": heatmap.wind_level,
            "rain_level": heatmap.rain_level,
            "snow_level": heatmap.snow_level,
            "wind_mph": heatmap.wind_mph,
            "rain_in_hr": heatmap.rain_in_hr,
            "snow_in_hr": heatmap.snow_in_hr,
        },
    }
