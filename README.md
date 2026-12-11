# Weather-Aware Truck Routing

React + Django app that compares 3 truck routes by forecast weather risk at the truck's ETA along each route, applies load-weight rules, and recommends the safest route. Results are shown on a map with a 0–48 h corridor weather heatmap.

> Status: feature-complete locally (routes, weather, risk, recommendation, map, heatmap). Not yet deployed.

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
| GET | `/api/geocode?q=` | Place search (US, Canada, Mexico) for the origin/destination inputs |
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
