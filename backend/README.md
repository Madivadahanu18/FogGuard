# FogGuard Backend (FastAPI + MongoDB Atlas + AWS Lambda)

Python 3.12 FastAPI service powering live weather visibility, ~2 km route segmentation, Nominatim geocoding (1 req/s), Overpass POIs, anonymous driver reports, telemetry stopped-traffic detection, SOS live location sharing, and moderation endpoints.

## AWS Lambda Readiness

- Entrypoint: `app.lambda_handler.handler` (`handler = Mangum(app)` in `Backend/app/lambda_handler.py`).
- `AsyncMongoClient` in `app/db.py` is created lazily on first DB access and reused across warm Lambda invocations.
- **Atlas Network Access note:** AWS Lambda without VPC/NAT uses dynamic egress IPs, so **MongoDB Atlas Network Access must allow `0.0.0.0/0`** for the hackathon. Trade-off: pair `0.0.0.0/0` with a strong URL-encoded password, least-privilege DB user scoped to `fogguard`, TLS (`certifi`), and non-committed env vars (`MONGODB_URI` is never logged or committed).

## Local Development (Windows PowerShell)

```powershell
Set-Location Backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --reload --port 8000
```

## Tests & Coverage

```powershell
Set-Location Backend
.\.venv\Scripts\python.exe -m pytest tests --cov=app.core --cov=app.services --cov-report=term-missing -v
```
