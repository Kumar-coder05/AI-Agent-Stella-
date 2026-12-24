"""STELLA FastAPI Application Entrypoint."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import (
    routes_chat,
    routes_conversations,
    routes_files,
    routes_health,
    routes_memories,
    routes_productivity,
    routes_search,
    routes_settings,
)
from app.core.config import get_settings
from app.core.security import RateLimiter
from app.database.db import init_db
from app.services.scheduler import scheduler

settings = get_settings()
rate_limiter = RateLimiter(max_requests=settings.rate_limit_per_minute, window_seconds=60)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    scheduler.start()
    yield
    await scheduler.stop()


app = FastAPI(
    title="STELLA API",
    description="Backend intelligence, memory, voice context, multimodal document analysis, web search, and productivity engine for STELLA.",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS — allow configured web dev/prod origins and Electron app:// / file:// null origin in desktop dev
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    path = request.url.path
    # Skip rate limit for health checks and SSE keepalive streams
    if path.startswith("/api/") and path not in {"/api/health", "/api/reminders/events"}:
        client_ip = request.client.host if request.client else "unknown"
        allowed, retry_after = rate_limiter.check(client_ip)
        if not allowed:
            return JSONResponse(
                status_code=429,
                content={"detail": f"Rate limit exceeded. Please wait {retry_after} seconds and try again."},
                headers={"Retry-After": str(retry_after)},
            )

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


app.include_router(routes_health.router)
app.include_router(routes_chat.router)
app.include_router(routes_conversations.router)
app.include_router(routes_memories.router)
app.include_router(routes_productivity.router)
app.include_router(routes_files.router)
app.include_router(routes_search.router)
app.include_router(routes_settings.router)


@app.get("/")
async def root():
    return {
        "name": "STELLA",
        "tagline": "Intelligence that feels natural.",
        "docs": "/docs",
        "health": "/api/health",
    }
