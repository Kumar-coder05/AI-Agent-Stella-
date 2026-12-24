"""Conversation history management endpoints."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from app.database import repositories as repo
from app.models.schemas import ConversationCreate, ConversationUpdate

router = APIRouter(prefix="/api/conversations", tags=["conversations"])


@router.get("")
async def list_conversations(search: Optional[str] = Query(default=None), limit: int = Query(default=100, ge=1, le=500)):
    return {"conversations": repo.list_conversations(search=search, limit=limit)}


@router.post("")
async def create_conversation(payload: ConversationCreate):
    return repo.create_conversation(title=payload.title)


@router.get("/{conversation_id}")
async def get_conversation(conversation_id: str):
    conv = repo.get_conversation(conversation_id, include_messages=True)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return conv


@router.patch("/{conversation_id}")
async def update_conversation(conversation_id: str, payload: ConversationUpdate):
    updated = repo.update_conversation(conversation_id, title=payload.title, pinned=payload.pinned)
    if not updated:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return updated


@router.delete("/{conversation_id}")
async def delete_conversation(conversation_id: str):
    ok = repo.delete_conversation(conversation_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return {"deleted": True, "id": conversation_id}


@router.delete("")
async def clear_conversations():
    count = repo.delete_all_conversations()
    return {"deleted_count": count}


@router.get("/{conversation_id}/export")
async def export_conversation(conversation_id: str, format: str = Query(default="markdown", pattern="^(markdown|json)$")):
    conv = repo.get_conversation(conversation_id, include_messages=True)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    if format == "json":
        return conv

    lines = [f"# {conv['title']}", f"_Exported from STELLA ({conv['updated_at']})_", ""]
    for m in conv.get("messages", []):
        role_label = "You" if m["role"] == "user" else "STELLA"
        lines.append(f"## {role_label}")
        if m.get("attachments"):
            att_list = ", ".join(a.get("original_name", "file") for a in m["attachments"])
            lines.append(f"_Attachments: {att_list}_")
            lines.append("")
        lines.append(m["content"] or (f"Error: {m['error']}" if m.get("error") else ""))
        if m.get("sources"):
            lines.append("")
            lines.append("**Sources:**")
            for s in m["sources"]:
                lines.append(f"- [{s.get('title', s.get('url'))}]({s.get('url')})")
        lines.append("")
    return {"filename": f"{conv['id'][:8]}-stella-chat.md", "content": "\n".join(lines)}
