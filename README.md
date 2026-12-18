# FogGuard — Winter Fog Road-Safety & Emergency Assistant

> WinterHacks 2026 project. Advisory only — always follow road signs and police instructions.

FogGuard helps drivers anticipate low-visibility winter fog corridors, locate verified off-road stopping plazas, crowdsource anonymous hazard alerts, detect sudden stopped traffic ahead, and trigger offline-capable SOS assistance without creating an account.

---

## Architecture

```text
┌─────────────────────────┐       HTTPS / JSON       ┌──────────────────────────────────┐
│  React 18 + Vite PWA    │ ───────────────────────► │  FastAPI (Backend/app)           │
│  (frontend/, Leaflet,   │                          │  AWS Lambda (Mangum handler)     │
│   Workbox, IndexedDB)   │ ◄─────────────────────── │  behind API Gateway HTTP API     │
└─────────────────────────┘                          └──────────┬──────────────┬────────┘
                                                                │              │
                                                   Lazy TLS     │              │ Cached + Timeouts
                                                   AsyncMongo   ▼              ▼
                                                  ┌──────────────────┐  ┌──────────────────────────┐
                                                  │  MongoDB Atlas   │  │ Open-Meteo (CC BY 4.0)   │
                                                  │  2dsphere + TTL  │  │ OSRM / Overpass /        │
                                                  │  indexes         │  │ Nominatim (1 req/s)      │
                                                  └──────────────────┘  └──────────────────────────┘
```

### Repository Structure

- [`frontend/`](frontend/) — Installable React 18 + TypeScript + Vite PWA (`vite-plugin-pwa`, Tailwind CSS, Leaflet, Zustand, IndexedDB offline route packs, on-device Web Worker camera estimator, `?demo=1` simulation mode).
- [`Backend/`](Backend/) — Python 3.12 FastAPI backend (`app/routers`, `app/services`, `app/core`, `app/models`, `app/lambda_handler.py`) connected to MongoDB Atlas via PyMongo Async (`AsyncMongoClient`).
- [`docs/FRONTEND_SPEC.md`](docs/FRONTEND_SPEC.md) — Single source of truth for product rules, fog thresholds, advisory speeds, and the REST API contract.

---

## Running Locally on Windows (PowerShell)

### 1. Backend (`Backend/`)

```powershell
Set-Location Backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
# Edit Backend\.env and set your real MONGODB_URI (never commit .env)
uvicorn app.main:app --reload --port 8000
```

Verify health endpoint at `http://127.0.0.1:8000/api/health`.

Run backend unit tests and coverage:

```powershell
Set-Location Backend
.\.venv\Scripts\python.exe -m pytest tests --cov=app.core --cov=app.services --cov-report=term-missing -v
```

### 2. Frontend (`frontend/`)

Open a second PowerShell window:

```powershell
Set-Location frontend
npm install
Copy-Item .env.example .env.local
# Set VITE_API_BASE_URL=http://127.0.0.1:8000 in frontend\.env.local
npm run dev
```

Open `http://localhost:5173` (or `http://localhost:5173/?demo=1` for deterministic NH65 demo simulation).

---

## Environment Variables

### Backend (`Backend/.env`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `MONGODB_URI` | Yes | — | MongoDB Atlas SRV connection string (URL-encode special password characters) |
| `MONGODB_DB` | No | `fogguard` | Target MongoDB database name |
| `CORS_ORIGINS` | No | `http://localhost:5173,http://127.0.0.1:5173` | Allowed frontend origins (comma-separated or JSON list) |
| `NOMINATIM_USER_AGENT` | No | `FogGuard/1.0 (WinterHacks 2026; road-safety PWA)` | Descriptive `User-Agent` sent to Nominatim and Overpass |
| `ADMIN_KEY` | No | _(empty)_ | Optional shared key checked via `X-Admin-Key` header for `/api/admin/reports/*` verify/dismiss |
| `LOG_LEVEL` | No | `INFO` | Python logging level |

### Frontend (`frontend/.env.local`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | No | _(empty)_ | Base URL of the FastAPI backend (e.g. `http://127.0.0.1:8000` or API Gateway URL) |
| `VITE_USE_MOCKS` | No | _(unset)_ | Dev-only flag (`true` enables MSW mocks during `vite dev`; excluded from production builds) |

---

## AWS Lambda & MongoDB Atlas Notes

- **Lambda Handler:** [`Backend/app/lambda_handler.py`](Backend/app/lambda_handler.py) exposes `handler = Mangum(app)`.
- **Lazy MongoDB Client:** `app.db.get_mongo_client()` instantiates a module-level `AsyncMongoClient` lazily on first database call rather than at module import time, reusing connections across warm Lambda invocations with `serverSelectionTimeoutMS=5000` and `tlsCAFile=certifi.where()`.
- **MongoDB Atlas Network Access (Hackathon Trade-off):** Because AWS Lambda functions outside a private VPC/NAT Gateway use ephemeral public egress IPs, **MongoDB Atlas → Network Access must allow `0.0.0.0/0`** for Lambda connectivity during the hackathon. **Security trade-off:** Compensate for open IP allowlisting by enforcing TLS (`certifi`), a high-entropy URL-encoded database password stored only in Lambda environment config / Secrets Manager (never committed), and a least-privilege database user scoped to the `fogguard` database. Production deployments should use VPC PrivateLink or an Atlas Peering / NAT Gateway static egress IP instead of `0.0.0.0/0`.
- **Frontend Static Hosting:** See [`frontend/DEPLOY.md`](frontend/DEPLOY.md) for S3 + CloudFront OAC configuration.

---

## Data Sources & Licences

| Source | Purpose | Licence / Attribution |
| --- | --- | --- |
| **OpenStreetMap** | Map tiles rendered in Leaflet | **ODbL** — © OpenStreetMap contributors |
| **Open-Meteo Weather API** | Hourly & current visibility, temperature, dew point, humidity, wind | **CC BY 4.0** — Weather data by Open-Meteo.com |
| **OSRM** (`router.project-osrm.org`) | Driving route geometry and corridor distance | **BSD-2-Clause** / OpenStreetMap data (**ODbL**) |
| **Overpass API** | Off-road fuel stations, rest areas, services, hospitals, clinics, police | **ODbL** — © OpenStreetMap contributors |
| **Nominatim** | Geocoding (strict 1 req/s rate limiter + descriptive `User-Agent` + 24 h cache) | **ODbL** — © OpenStreetMap contributors |
| **Static Country JSON** | Country emergency numbers (`Backend/app/data/emergency_numbers.json`) | Built-in static reference |

External calls enforce strict timeouts (`8 s` for Open-Meteo, Nominatim, OSRM; `25 s` for Overpass), 1 retry on transient failure, and MongoDB cache fallback with `stale=true` rather than fabricated data.

---

## AI Tools Used

- **Antigravity (Google DeepMind):** Agentic coding assistant used to scaffold, implement, audit, and test the React TypeScript PWA, FastAPI backend services, MongoDB integration, and documentation.
- **On-device deterministic heuristics:** Client-side camera visibility estimation (`frontend/src/features/camera`) runs Dark Channel Prior, RMS contrast, and Sobel edge density locally inside a browser Web Worker with zero cloud inference or image uploads.
