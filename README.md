# Weather-Aware Truck Routing

React + Django app that compares 3 truck routes by forecast weather risk at the truck's ETA along each route, applies load-weight rules, and recommends the safest route. Results are shown on a map with a 0–48 h corridor weather heatmap.

> Status: feature-complete locally (routes, weather, risk, recommendation, map, heatmap). Not yet deployed.

## How it works

A plan request runs this pipeline (`backend/services/trip_planner.py`):

1. **Routes.** TomTom truck routing with `vehicleWeight` = load + 35,000 lb tractor-trailer tare
   (`TRUCK_TARE_LBS`), live traffic and the chosen departure time, asking for 2 alternatives.
2. **Third route when TomTom returns fewer than 3.** The app blocks small boxes at 30%, 50% and 70%
   along the routes it already has (two box sizes, requested in parallel) so TomTom finds a different
   corridor on real roads. A result that is ≥85% the same road as an existing route is discarded.
   If that still fails, it routes through a point pushed sideways from the trip midpoint.
3. **Checkpoints.** One every 10, 25 or 50 **road** miles (user's choice), plus origin and destination.
   A final checkpoint within 0.5 mi of the destination is merged into it.
4. **ETA per checkpoint.** Departure time plus elapsed driving time. Elapsed time is interpolated
   between TomTom's turn-by-turn instruction times, so slow urban stretches and fast interstate
   stretches are reflected rather than spread evenly over the trip.
5. **Weather at the ETA.** Open-Meteo hourly forecast, interpolated to the exact ETA:
   sustained wind (`wind_speed_10m`, mph), rain + showers (in/hr) and snowfall (in/hr).
   Open-Meteo reports precipitation as the total for the *preceding* hour, so each value is treated as
   centred 30 minutes before its timestamp. Gusts are shown but not scored.
6. **Risk per checkpoint**, then **route summary** and **recommendation** (rules below).

The corridor heatmap (`POST /api/heatmap`) is a grid of up to 350 points within 30 mi of the
routes. All 49 hourly frames (0–48 h from departure) are fetched once; moving the slider only
re-colours the grid on the GPU, and truck markers show where each route's truck would be at that hour.

## Risk and recommendation rules

The brief's thresholds share values at the edges of neighbouring bands, so each edge is fixed explicitly
(`backend/domain/risk.py`, tested in `tests/test_risk.py`):

| Condition | Low | Moderate | High | Severe | No Travel |
|---|---|---|---|---|---|
| Wind (mph) | < 25 | 25 – < 35 | 35 – < 45 | 45 – < 55 | ≥ 55 |
| Rain (in/hr) | < 0.10 | 0.10 – < 0.25 | 0.25 – < 0.50 | 0.50 – 1.00 | > 1.00 |
| Snow (in/hr) | < 0.5 | 0.5 – < 1.0 | 1.0 – < 2.0 | 2.0 – 3.0 | > 3.0 |

- Each band includes its lower bound. The top of the scale follows the brief's wording:
  55 mph is No Travel, but exactly 1.00 in/hr rain and 3.0 in/hr snow are still Severe.
- **Load rules** only ever raise the wind level: 45–54 mph with load **over** 30,000 lb → No Travel;
  35–44 mph with load **over** 40,000 lb → Severe. ≥ 55 mph is No Travel for any load.
- A checkpoint's level is the worst of wind (after load rules), rain and snow. The reasons are kept
  and shown in the checkpoint popup, e.g. "Wind 40 mph (High) with load over 40,000 lb: Severe".
- **Miles per level:** each stretch between two checkpoints takes the worse level of its two ends
  (conservative). **Average risk** is the distance-weighted mean score (Low 0 … No Travel 4).
- **Recommendation** compares routes in this order: fewest No Travel miles, fewest Severe miles,
  fewest High miles, lowest average risk, shortest travel time. No Travel is not in the brief's list,
  but a route through No Travel conditions must never beat one that avoids them. Values are rounded
  before comparing (0.1 mi, 0.01 risk, 1 min) so float noise never decides. The UI states the
  criterion that decided it. If every route crosses No Travel, nothing is recommended and the driver
  is told to delay departure.

## Assumptions and limits

- Departure must be between 1 hour ago and 7 days ahead (forecast range).
- Units are US (miles, mph, in/hr) because the brief's thresholds are; place search is worldwide.
- ETAs come from TomTom's traffic-aware driving time and don't include rest or hours-of-service stops.
- Forecast points are snapped to a 0.05° grid (≈3.5 mi), finer than the forecast models themselves,
  so overlapping routes and repeat requests share cached forecasts (30 min).
- Provider calls retry once on timeouts and 502/503/504. Missing keys, quotas, unroutable trips and
  missing forecasts return clear errors that the UI explains.
- TomTom responses take 4–8 s for long trips with turn-by-turn detail; that detail is kept because
  it makes checkpoint ETAs more accurate.

## Stack

| Layer | Tech |
|---|---|
| Backend | Django 5.2, Django REST Framework, httpx |
| Routing / geocoding | TomTom Routing (truck mode) + Search APIs |
| Weather | Open-Meteo hourly forecast (no key) |
| Frontend | React 19, TypeScript, Vite, TanStack Query, Tailwind CSS 4 |
| Map | MapLibre GL (react-map-gl) + deck.gl, CARTO Positron basemap |

## Repository layout

```
backend/
  config/      Django settings & URLs
  api/         HTTP layer (views, serializers, urls)
  domain/      pure logic: sampling, risk rules, scoring, recommendation (no I/O)
  services/    provider adapters: TomTom, Open-Meteo
  tests/       pytest suite
frontend/
  src/api/         typed API client
  src/pages/       landing page (/) — the trip planner lives at /plan
  src/components/  UI + map components
```

## Local development

Prerequisites: Python 3.12+, Node 20+.

```bash
cp .env.example .env            # then set TOMTOM_API_KEY
```

**Backend** (http://127.0.0.1:8000):

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate          # macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
python manage.py runserver
```

**Frontend** (http://localhost:5173, proxies `/api` to the backend):

```bash
cd frontend
npm install
npm run dev
```

## Quality checks

```bash
cd backend  && ruff check . && ruff format --check . && pytest
cd frontend && npm run lint && npm run build
```

The backend suite covers every threshold edge and load rule, checkpoint spacing and ETA
interpolation, mileage scoring, the recommendation order and its stated reason, the third-route
fallback, provider error handling and retries (mocked with respx), and the API endpoints.

## Production build (single service)

`npm run build` writes `frontend/dist/`. Django serves those files from the site root via WhiteNoise, and serves `index.html` for every non-`/api` path, so one web process hosts both the API and the UI:

```bash
cd frontend && npm ci && npm run build
cd ../backend && pip install -r requirements.txt && python manage.py collectstatic --noinput
gunicorn config.wsgi --bind 0.0.0.0:$PORT
```

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Liveness check; reports demo mode and whether a TomTom key is configured |
| GET | `/api/geocode?q=` | Worldwide place search for the origin/destination inputs |
| POST | `/api/trips/plan` | 3 routes with checkpoints, weather at ETA, risk levels, summaries and the recommendation |
| POST | `/api/heatmap` | Hourly risk/wind/rain/snow for a grid around the routes, 0–48 h from departure |

`POST /api/trips/plan` body:

```json
{
  "origin": { "lat": 39.7392, "lon": -104.9903, "label": "Denver, CO" },
  "destination": { "lat": 41.8781, "lon": -87.6298, "label": "Chicago, IL" },
  "departure": "2026-12-12T06:00:00-07:00",
  "load_lbs": 42000,
  "interval_mi": 25
}
```

Errors return `{"detail": "..."}`: 400 for invalid input, 422 when no route or forecast exists,
502/503 when a provider fails, is rate-limited or isn't configured.

## Demo mode

Set `DEMO_PROVIDERS=true` in `.env` to run without API keys: the backend generates three
synthetic routes between any two places, a few storm cells drifting east, and a small city list
for search. The UI shows a "Demo data" badge. Never enable it in production.

## Weather quota note

Open-Meteo's free tier is limited to 10,000 calls/day **per IP address**, and every location in a
batched request counts. Shared IPs (mobile carriers, cloud hosts) can exhaust it. The app snaps
points to a 0.05° grid, caches forecasts for 30 minutes, and caps the heatmap at 350 points; for
production set `OPEN_METEO_API_KEY` to use Open-Meteo's paid endpoint with its own quota.
