"""Persistent long-term memory endpoints with privacy protection."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from app.core.security import is_sensitive_memory_content
from app.database import repositories as repo
from app.memory.manager import detect_potential_conflicts, retrieve_relevant_memories
from app.models.schemas import MemoryCreate, MemoryUpdate

router = APIRouter(prefix="/api/memories", tags=["memories"])


@router.get("")
async def list_memories(
    category: Optional[str] = Query(default=None),
    approved_only: bool = Query(default=False),
    search: Optional[str] = Query(default=None),
):
    prefs = repo.get_all_preferences()
    return {
        "memory_enabled": prefs.get("memory_enabled", True),
        "memories": repo.list_memories(category=category, approved_only=approved_only, search=search),
    }


@router.post("")
async def create_memory(payload: MemoryCreate):
    sensitive, label = is_sensitive_memory_content(payload.content)
    if sensitive:
        raise HTTPException(
            status_code=400,
            detail=f"Blocked for your privacy: detected {label}. Please do not store secrets or credentials in Stella's memory.",
        )
    conflicts = detect_potential_conflicts(payload.content, payload.category)
    mem = repo.create_memory(
        content=payload.content,
        category=payload.category,
        importance=payload.importance,
        approved=payload.approved,
        source_conversation_id=payload.source_conversation_id,
    )
    return {"memory": mem, "potential_conflicts": conflicts}


@router.get("/search")
async def search_relevant_memories(q: str = Query(..., min_length=1), limit: int = Query(default=10, ge=1, le=50)):
    return {"memories": retrieve_relevant_memories(q, limit=limit)}


@router.patch("/{memory_id}")
async def update_memory(memory_id: str, payload: MemoryUpdate):
    if payload.content is not None:
        sensitive, label = is_sensitive_memory_content(payload.content)
        if sensitive:
            raise HTTPException(
                status_code=400,
                detail=f"Blocked for your privacy: detected {label}.",
            )
    updated = repo.update_memory(memory_id, payload.model_dump(exclude_unset=True))
    if not updated:
        raise HTTPException(status_code=404, detail="Memory not found.")
    return updated


@router.delete("/{memory_id}")
async def delete_memory(memory_id: str):
    ok = repo.delete_memory(memory_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Memory not found.")
    return {"deleted": True, "id": memory_id}


@router.delete("")
async def clear_memories():
    count = repo.clear_all_memories()
    return {"deleted_count": count}
