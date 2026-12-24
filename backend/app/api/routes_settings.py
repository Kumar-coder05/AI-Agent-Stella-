"""Settings, preferences, live model discovery, and secure localhost-only API key management."""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, HTTPException, Request

from app.ai.gemini_client import list_live_gemini_models, test_gemini_connection
from app.core.config import (
    ALLOWED_GEMINI_MODELS,
    get_settings,
    mask_secret,
    normalize_gemini_model,
    update_runtime_api_key,
)
from app.core.security import is_localhost_request
from app.database import repositories as repo
from app.models.schemas import ApiKeyUpdateRequest, PreferencesUpdate
from app.services.search import get_search_provider_status

router = APIRouter(prefix="/api/settings", tags=["settings"])


def _keys_status() -> dict:
    s = get_settings()
    return {
        "gemini": {"configured": bool(s.gemini_api_key), "hint": mask_secret(s.gemini_api_key)},
        "tavily": {"configured": bool(s.tavily_api_key), "hint": mask_secret(s.tavily_api_key)},
        "serper": {"configured": bool(s.serper_api_key), "hint": mask_secret(s.serper_api_key)},
    }


@router.get("")
async def get_settings_bundle():
    s = get_settings()
    return {
        "preferences": repo.get_all_preferences(),
        "keys": _keys_status(),
        "allow_runtime_key_update": s.allow_runtime_key_update,
        "available_models": ALLOWED_GEMINI_MODELS,
        "search": get_search_provider_status(),
        "max_upload_mb": s.max_upload_mb,
    }


@router.get("/models")
async def get_live_models():
    models = await asyncio.to_thread(list_live_gemini_models)
    return {"models": models}


@router.post("/test-gemini")
async def test_gemini_endpoint(payload: dict | None = None):
    model = (payload or {}).get("model") if isinstance(payload, dict) else None
    result = await asyncio.to_thread(test_gemini_connection, model)
    return result


@router.patch("/preferences")
async def update_preferences(payload: PreferencesUpdate):
    updates = payload.model_dump(exclude_unset=True)
    if "gemini_model" in updates and updates["gemini_model"]:
        updates["gemini_model"] = normalize_gemini_model(updates["gemini_model"])
    prefs = repo.update_preferences(updates)
    return {"preferences": prefs}


@router.post("/api-key")
async def save_api_key(request: Request, payload: ApiKeyUpdateRequest):
    settings = get_settings()
    if not settings.allow_runtime_key_update:
        raise HTTPException(
            status_code=403,
            detail="Runtime API key updates are disabled. Edit backend/.env directly and restart the server.",
        )
    if not is_localhost_request(request):
        raise HTTPException(
            status_code=403,
            detail="API keys can only be updated from localhost for security.",
        )
    key_map = {
        "gemini": "GEMINI_API_KEY",
        "tavily": "TAVILY_API_KEY",
        "serper": "SERPER_API_KEY",
    }
    update_runtime_api_key(key_map[payload.provider], payload.api_key, persist_to_env=payload.persist_to_env)
    return {"updated": True, "provider": payload.provider, "keys": _keys_status()}
