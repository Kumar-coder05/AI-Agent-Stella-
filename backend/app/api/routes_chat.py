"""Streaming and non-streaming chat endpoints powered by Google Gemini."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from app.ai.gemini_client import GeminiConfigError, stream_stella_response
from app.database import repositories as repo
from app.memory.manager import extract_memory_candidates
from app.models.schemas import ChatRequest
from app.nlp.analyzer import analyze_message

router = APIRouter(prefix="/api/chat", tags=["chat"])


def _auto_title(message: str) -> str:
    cleaned = " ".join(message.strip().split())
    if len(cleaned) <= 48:
        return cleaned or "New conversation"
    return cleaned[:45].rsplit(" ", 1)[0] + "…"


def _sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


@router.post("/stream")
async def chat_stream(req: ChatRequest):
    prefs = repo.get_all_preferences()
    tz = req.timezone or prefs.get("timezone") or "UTC"

    # Resolve or create conversation
    if req.conversation_id:
        conv = repo.get_conversation(req.conversation_id, include_messages=True)
        if not conv:
            raise HTTPException(status_code=404, detail="Conversation not found.")
        history = conv.get("messages", [])
        conversation_id = conv["id"]
    else:
        conv = repo.create_conversation(title=_auto_title(req.message))
        history = []
        conversation_id = conv["id"]

    # NLP analysis on latest prompt
    nlp_meta = analyze_message(req.message, has_files=bool(req.file_ids))

    # Gather attachment metadata for storing on the user message
    attachments_meta: list[dict[str, Any]] = []
    for fid in req.file_ids:
        rec = repo.get_uploaded_file(fid)
        if rec:
            attachments_meta.append(
                {
                    "id": rec["id"],
                    "original_name": rec["original_name"],
                    "extension": rec["extension"],
                    "mime_type": rec["mime_type"],
                    "size_bytes": rec["size_bytes"],
                    "is_image": rec["is_image"],
                    "summary_hint": rec["summary_hint"],
                    "page_count": rec["page_count"],
                }
            )

    # Save user message immediately
    user_msg = repo.add_message(
        conversation_id=conversation_id,
        role="user",
        content=req.message,
        attachments=attachments_meta,
        nlp_meta=nlp_meta,
    )

    # Update generic default title on first message
    if conv["title"] == "New conversation" and not history:
        repo.update_conversation(conversation_id, title=_auto_title(req.message))

    # Extract consent-based memory suggestions
    memory_suggestions: list[dict[str, Any]] = []
    if req.use_memory and prefs.get("memory_enabled", True) and prefs.get("auto_suggest_memory", True):
        memory_suggestions = extract_memory_candidates(req.message)

    async def event_generator():
        yield _sse(
            "meta",
            {
                "conversation_id": conversation_id,
                "user_message": user_msg,
                "nlp_meta": nlp_meta,
                "memory_suggestions": memory_suggestions,
            },
        )
        try:
            final_text = ""
            final_sources: list[dict[str, Any]] = []
            final_tools: list[dict[str, Any]] = []

            async for ev in stream_stella_response(
                conversation_id=conversation_id,
                history_messages=history,
                user_message=req.message,
                file_ids=req.file_ids,
                nlp_meta=nlp_meta,
                use_web_search=req.use_web_search,
                use_memory=req.use_memory,
                voice_mode=req.voice_mode,
                language=req.language,
                user_timezone=tz,
                model_override=req.model,
                temperature_override=req.temperature,
            ):
                etype = ev.get("type")
                if etype == "token":
                    yield _sse("token", {"text": ev["text"]})
                elif etype == "status":
                    yield _sse("status", ev)
                elif etype == "tool_call":
                    yield _sse("tool_call", ev)
                elif etype == "tool_result":
                    yield _sse("tool_result", ev)
                elif etype == "sources":
                    yield _sse("sources", {"sources": ev["sources"]})
                elif etype == "error":
                    err_msg = ev["message"]
                    saved_err = repo.add_message(
                        conversation_id=conversation_id,
                        role="assistant",
                        content="",
                        error=err_msg,
                    )
                    yield _sse("error", {"message": err_msg, "assistant_message": saved_err})
                    return
                elif etype == "done":
                    final_text = ev["text"]
                    final_sources = ev["sources"]
                    final_tools = ev["tool_events"]

            assistant_msg = repo.add_message(
                conversation_id=conversation_id,
                role="assistant",
                content=final_text,
                sources=final_sources,
                tool_events=final_tools,
                memory_suggestions=memory_suggestions,
            )
            yield _sse(
                "done",
                {
                    "conversation_id": conversation_id,
                    "assistant_message": assistant_msg,
                    "memory_suggestions": memory_suggestions,
                },
            )
        except GeminiConfigError as exc:
            err_msg = str(exc)
            saved_err = repo.add_message(
                conversation_id=conversation_id,
                role="assistant",
                content="",
                error=err_msg,
            )
            yield _sse("error", {"message": err_msg, "code": "missing_api_key", "assistant_message": saved_err})
        except Exception as exc:
            err_msg = f"Unexpected chat error: {exc}"
            saved_err = repo.add_message(
                conversation_id=conversation_id,
                role="assistant",
                content="",
                error=err_msg,
            )
            yield _sse("error", {"message": err_msg, "assistant_message": saved_err})

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/analyze-nlp")
async def analyze_prompt_nlp(payload: dict[str, Any]):
    text = str(payload.get("text", "")).strip()
    if not text:
        raise HTTPException(status_code=400, detail="Field 'text' is required.")
    return analyze_message(text, has_files=bool(payload.get("has_files", False)))
