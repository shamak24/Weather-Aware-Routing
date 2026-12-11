# Weather-Aware Truck Routing

React + Django app that compares 3 truck routes by forecast weather risk at the truck's ETA along each route, applies load-weight rules, and recommends the safest route. Results are shown on a map with a 0–48 h corridor weather heatmap.

> Status: project skeleton (Phase 0). See [PLAN.md](PLAN.md) for the full design and roadmap.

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
| GET | `/api/health` | Liveness check; reports whether a TomTom key is configured |

More endpoints (`/api/trips/plan`, `/api/heatmap`, `/api/geocode`) arrive in later phases; see [PLAN.md §2](PLAN.md).
