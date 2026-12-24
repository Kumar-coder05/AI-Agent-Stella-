"""Web search and safe webpage extraction endpoints."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.models.schemas import FetchUrlRequest, SearchRequest
from app.services.search import fetch_webpage_text, get_search_provider_status, perform_web_search

router = APIRouter(prefix="/api/search", tags=["search"])


@router.get("/status")
async def search_status():
    return get_search_provider_status()


@router.post("")
async def web_search(payload: SearchRequest):
    return await perform_web_search(payload.query, max_results=payload.max_results)


@router.post("/fetch")
async def fetch_url(payload: FetchUrlRequest):
    try:
        return await fetch_webpage_text(payload.url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Failed to fetch URL: {exc}") from exc
