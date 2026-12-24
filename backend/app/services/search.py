"""Genuine web search and safe webpage text fetching (Tavily / Serper / DuckDuckGo)."""

from __future__ import annotations

import asyncio
from typing import Any

import httpx
from bs4 import BeautifulSoup

from app.core.config import get_settings
from app.core.security import validate_public_url


async def _search_tavily(query: str, max_results: int, api_key: str) -> list[dict[str, str]]:
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            "https://api.tavily.com/search",
            json={
                "api_key": api_key,
                "query": query,
                "max_results": max_results,
                "search_depth": "basic",
            },
        )
        resp.raise_for_status()
        data = resp.json()
    results = []
    for item in data.get("results", [])[:max_results]:
        results.append(
            {
                "title": (item.get("title") or "").strip(),
                "url": (item.get("url") or "").strip(),
                "snippet": (item.get("content") or "").strip()[:500],
                "provider": "tavily",
            }
        )
    return results


async def _search_serper(query: str, max_results: int, api_key: str) -> list[dict[str, str]]:
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            "https://google.serper.dev/search",
            headers={"X-API-KEY": api_key, "Content-Type": "application/json"},
            json={"q": query, "num": max_results},
        )
        resp.raise_for_status()
        data = resp.json()
    results = []
    for item in data.get("organic", [])[:max_results]:
        results.append(
            {
                "title": (item.get("title") or "").strip(),
                "url": (item.get("link") or "").strip(),
                "snippet": (item.get("snippet") or "").strip()[:500],
                "provider": "serper",
            }
        )
    return results


def _search_ddgs_sync(query: str, max_results: int) -> list[dict[str, str]]:
    from ddgs import DDGS

    last_err: Exception | None = None
    for backend in ("yahoo", "bing", "auto"):
        try:
            results: list[dict[str, str]] = []
            with DDGS() as ddgs:
                for item in ddgs.text(query, max_results=max_results, backend=backend):
                    url = (item.get("href") or item.get("url") or "").strip()
                    if not url:
                        continue
                    results.append(
                        {
                            "title": (item.get("title") or url).strip(),
                            "url": url,
                            "snippet": (item.get("body") or "").strip()[:500],
                            "provider": f"ddgs-{backend}",
                        }
                    )
            if results:
                return results
        except Exception as exc:
            last_err = exc
            continue
    if last_err:
        raise last_err
    return []


async def perform_web_search(query: str, max_results: int = 6) -> dict[str, Any]:
    """Execute a genuine web search using the best configured provider."""
    settings = get_settings()
    cleaned_query = query.strip()
    if not cleaned_query:
        return {"query": query, "provider": "none", "results": [], "error": "Empty search query."}

    errors: list[str] = []

    if settings.tavily_api_key:
        try:
            items = await _search_tavily(cleaned_query, max_results, settings.tavily_api_key)
            return {"query": cleaned_query, "provider": "tavily", "results": items, "error": None}
        except Exception as exc:
            errors.append(f"Tavily: {exc}")

    if settings.serper_api_key:
        try:
            items = await _search_serper(cleaned_query, max_results, settings.serper_api_key)
            return {"query": cleaned_query, "provider": "serper", "results": items, "error": None}
        except Exception as exc:
            errors.append(f"Serper: {exc}")

    try:
        items = await asyncio.to_thread(_search_ddgs_sync, cleaned_query, max_results)
        return {"query": cleaned_query, "provider": "duckduckgo", "results": items, "error": None}
    except Exception as exc:
        errors.append(f"DuckDuckGo: {exc}")

    return {
        "query": cleaned_query,
        "provider": "unavailable",
        "results": [],
        "error": (
            "Web search is currently unavailable. "
            + " | ".join(errors)
            + ". Check your internet connection or configure TAVILY_API_KEY / SERPER_API_KEY in backend/.env."
        ),
    }


async def fetch_webpage_text(url: str, max_chars: int = 8000) -> dict[str, Any]:
    """Safely fetch and extract readable text from a public HTTP/HTTPS webpage."""
    safe_url = validate_public_url(url)
    headers = {
        "User-Agent": "Mozilla/5.0 (compatible; StellaAssistant/1.0)",
        "Accept": "text/html,text/plain;q=0.9,*/*;q=0.5",
    }
    async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
        resp = await client.get(safe_url, headers=headers)
        resp.raise_for_status()
        # Re-validate final URL after redirects
        validate_public_url(str(resp.url))
        ctype = resp.headers.get("content-type", "")
        raw_text = resp.text

    if "html" in ctype.lower():
        soup = BeautifulSoup(raw_text, "html.parser")
        for tag in soup(["script", "style", "noscript", "svg", "nav", "footer", "header"]):
            tag.decompose()
        title = (soup.title.string.strip() if soup.title and soup.title.string else safe_url)[:200]
        text = "\n".join(line.strip() for line in soup.get_text("\n").splitlines() if line.strip())
    else:
        title = safe_url
        text = raw_text.strip()

    return {
        "url": safe_url,
        "title": title,
        "content": text[:max_chars],
        "truncated": len(text) > max_chars,
    }


def get_search_provider_status() -> dict[str, Any]:
    settings = get_settings()
    if settings.tavily_api_key:
        active = "tavily"
    elif settings.serper_api_key:
        active = "serper"
    else:
        active = "duckduckgo"
    return {
        "active_provider": active,
        "tavily_configured": bool(settings.tavily_api_key),
        "serper_configured": bool(settings.serper_api_key),
        "gemini_grounding_enabled": settings.gemini_use_search_grounding,
    }
