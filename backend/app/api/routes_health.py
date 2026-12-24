"""Health and system status endpoints."""

from __future__ import annotations

from fastapi import APIRouter

from app.ai.gemini_client import get_gemini_status
from app.core.config import ALLOWED_GEMINI_MODELS, get_settings
from app.services.search import get_search_provider_status

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health")
async def health_check():
    settings = get_settings()
    return {
        "status": "ok",
        "app": "STELLA",
        "tagline": "Intelligence that feels natural.",
        "version": "1.0.0",
        "gemini": get_gemini_status(),
        "search": get_search_provider_status(),
        "max_upload_mb": settings.max_upload_mb,
        "available_models": ALLOWED_GEMINI_MODELS,
    }
