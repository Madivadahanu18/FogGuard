"""AWS Lambda ASGI handler powered by Mangum with lazy MongoDB client initialization."""

from __future__ import annotations

from mangum import Mangum

from app.main import app

handler = Mangum(app)
