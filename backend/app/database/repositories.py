"""Data repositories for SQLite persistence."""

from __future__ import annotations

import json
import uuid
from typing import Any, Optional

from app.core.config import DEFAULT_GEMINI_MODEL, normalize_gemini_model
from app.database.db import get_conn, utc_now_iso


def _new_id() -> str:
    return uuid.uuid4().hex


# ============================================================
# Preferences
# ============================================================
def get_all_preferences() -> dict[str, Any]:
    with get_conn() as conn:
        rows = conn.execute("SELECT key, value FROM preferences").fetchall()
    raw = {r["key"]: r["value"] for r in rows}

    def _b(key: str, default: bool) -> bool:
        val = raw.get(key)
        if val is None:
            return default
        return val.lower() in {"1", "true", "yes", "on"}

    def _f(key: str, default: float) -> float:
        try:
            return float(raw.get(key, default))
        except (TypeError, ValueError):
            return default

    def _i(key: str, default: int) -> int:
        try:
            return int(raw.get(key, default))
        except (TypeError, ValueError):
            return default

    return {
        "user_name": raw.get("user_name", "Friend"),
        "theme": raw.get("theme", "dark"),
        "gemini_model": normalize_gemini_model(raw.get("gemini_model", DEFAULT_GEMINI_MODEL)),
        "temperature": _f("temperature", 0.7),
        "max_output_tokens": _i("max_output_tokens", 4096),
        "system_instructions": raw.get("system_instructions", ""),
        "memory_enabled": _b("memory_enabled", True),
        "auto_suggest_memory": _b("auto_suggest_memory", True),
        "voice_name": raw.get("voice_name", ""),
        "voice_rate": _f("voice_rate", 1.0),
        "voice_language": raw.get("voice_language", "en-US"),
        "auto_speak_in_voice_mode": _b("auto_speak_in_voice_mode", True),
        "orb_renderer": raw.get("orb_renderer", "auto"),
        "timezone": raw.get("timezone", "UTC"),
        "use_search_grounding": _b("use_search_grounding", False),
    }


def update_preferences(updates: dict[str, Any]) -> dict[str, Any]:
    now = utc_now_iso()
    with get_conn() as conn:
        for key, value in updates.items():
            if value is None:
                continue
            if isinstance(value, bool):
                stored = "true" if value else "false"
            else:
                stored = str(value)
            conn.execute(
                """
                INSERT INTO preferences (key, value, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (key, stored, now),
            )
    return get_all_preferences()


# ============================================================
# Conversations & Messages
# ============================================================
def create_conversation(title: Optional[str] = None) -> dict[str, Any]:
    cid = _new_id()
    now = utc_now_iso()
    final_title = (title or "New conversation").strip()[:200] or "New conversation"
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO conversations (id, title, pinned, created_at, updated_at) VALUES (?, ?, 0, ?, ?)",
            (cid, final_title, now, now),
        )
    return {
        "id": cid,
        "title": final_title,
        "pinned": False,
        "message_count": 0,
        "created_at": now,
        "updated_at": now,
    }


def list_conversations(search: Optional[str] = None, limit: int = 100) -> list[dict[str, Any]]:
    with get_conn() as conn:
        if search and search.strip():
            like = f"%{search.strip()}%"
            rows = conn.execute(
                """
                SELECT c.*, COUNT(m.id) AS message_count
                FROM conversations c
                LEFT JOIN messages m ON m.conversation_id = c.id
                WHERE c.title LIKE ?
                   OR EXISTS (
                       SELECT 1 FROM messages m2
                       WHERE m2.conversation_id = c.id AND m2.content LIKE ?
                   )
                GROUP BY c.id
                ORDER BY c.pinned DESC, c.updated_at DESC
                LIMIT ?
                """,
                (like, like, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT c.*, COUNT(m.id) AS message_count
                FROM conversations c
                LEFT JOIN messages m ON m.conversation_id = c.id
                GROUP BY c.id
                ORDER BY c.pinned DESC, c.updated_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
    return [
        {
            "id": r["id"],
            "title": r["title"],
            "pinned": bool(r["pinned"]),
            "message_count": r["message_count"],
            "created_at": r["created_at"],
            "updated_at": r["updated_at"],
        }
        for r in rows
    ]


def get_conversation(conversation_id: str, include_messages: bool = True) -> Optional[dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute(
            """
            SELECT c.*, (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
            FROM conversations c WHERE c.id = ?
            """,
            (conversation_id,),
        ).fetchone()
        if not row:
            return None
        conv = {
            "id": row["id"],
            "title": row["title"],
            "pinned": bool(row["pinned"]),
            "message_count": row["message_count"],
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }
        if include_messages:
            msg_rows = conn.execute(
                "SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC",
                (conversation_id,),
            ).fetchall()
            conv["messages"] = [_row_to_message(m) for m in msg_rows]
    return conv


def update_conversation(
    conversation_id: str, title: Optional[str] = None, pinned: Optional[bool] = None
) -> Optional[dict[str, Any]]:
    existing = get_conversation(conversation_id, include_messages=False)
    if not existing:
        return None
    new_title = title.strip()[:200] if title is not None else existing["title"]
    new_pinned = int(pinned) if pinned is not None else int(existing["pinned"])
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            "UPDATE conversations SET title = ?, pinned = ?, updated_at = ? WHERE id = ?",
            (new_title, new_pinned, now, conversation_id),
        )
    return get_conversation(conversation_id, include_messages=False)


def delete_conversation(conversation_id: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM conversations WHERE id = ?", (conversation_id,))
    return cur.rowcount > 0


def delete_all_conversations() -> int:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM conversations")
    return cur.rowcount


def _row_to_message(r: Any) -> dict[str, Any]:
    return {
        "id": r["id"],
        "conversation_id": r["conversation_id"],
        "role": r["role"],
        "content": r["content"],
        "attachments": json.loads(r["attachments_json"] or "[]"),
        "sources": json.loads(r["sources_json"] or "[]"),
        "tool_events": json.loads(r["tool_events_json"] or "[]"),
        "nlp_meta": json.loads(r["nlp_meta_json"]) if r["nlp_meta_json"] else None,
        "memory_suggestions": json.loads(r["memory_suggestions_json"] or "[]"),
        "error": r["error"],
        "created_at": r["created_at"],
    }


def add_message(
    conversation_id: str,
    role: str,
    content: str,
    attachments: Optional[list[dict[str, Any]]] = None,
    sources: Optional[list[dict[str, Any]]] = None,
    tool_events: Optional[list[dict[str, Any]]] = None,
    nlp_meta: Optional[dict[str, Any]] = None,
    memory_suggestions: Optional[list[dict[str, Any]]] = None,
    error: Optional[str] = None,
) -> dict[str, Any]:
    mid = _new_id()
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO messages (
                id, conversation_id, role, content, attachments_json,
                sources_json, tool_events_json, nlp_meta_json,
                memory_suggestions_json, error, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                mid,
                conversation_id,
                role,
                content,
                json.dumps(attachments or []),
                json.dumps(sources or []),
                json.dumps(tool_events or []),
                json.dumps(nlp_meta) if nlp_meta else None,
                json.dumps(memory_suggestions or []),
                error,
                now,
            ),
        )
        conn.execute(
            "UPDATE conversations SET updated_at = ? WHERE id = ?",
            (now, conversation_id),
        )
    return {
        "id": mid,
        "conversation_id": conversation_id,
        "role": role,
        "content": content,
        "attachments": attachments or [],
        "sources": sources or [],
        "tool_events": tool_events or [],
        "nlp_meta": nlp_meta,
        "memory_suggestions": memory_suggestions or [],
        "error": error,
        "created_at": now,
    }


# ============================================================
# Memories
# ============================================================
def _row_to_memory(r: Any) -> dict[str, Any]:
    return {
        "id": r["id"],
        "content": r["content"],
        "category": r["category"],
        "importance": r["importance"],
        "approved": bool(r["approved"]),
        "source_conversation_id": r["source_conversation_id"],
        "created_at": r["created_at"],
        "updated_at": r["updated_at"],
    }


def create_memory(
    content: str,
    category: str = "preference",
    importance: int = 3,
    approved: bool = True,
    source_conversation_id: Optional[str] = None,
) -> dict[str, Any]:
    mid = _new_id()
    now = utc_now_iso()
    cleaned = content.strip()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO memories (id, content, category, importance, approved, source_conversation_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (mid, cleaned, category, importance, int(approved), source_conversation_id, now, now),
        )
    return {
        "id": mid,
        "content": cleaned,
        "category": category,
        "importance": importance,
        "approved": approved,
        "source_conversation_id": source_conversation_id,
        "created_at": now,
        "updated_at": now,
    }


def list_memories(
    category: Optional[str] = None,
    approved_only: bool = False,
    search: Optional[str] = None,
) -> list[dict[str, Any]]:
    clauses = []
    params: list[Any] = []
    if category:
        clauses.append("category = ?")
        params.append(category)
    if approved_only:
        clauses.append("approved = 1")
    if search and search.strip():
        clauses.append("content LIKE ?")
        params.append(f"%{search.strip()}%")
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with get_conn() as conn:
        rows = conn.execute(
            f"SELECT * FROM memories {where} ORDER BY approved DESC, importance DESC, updated_at DESC",
            params,
        ).fetchall()
    return [_row_to_memory(r) for r in rows]


def get_memory(memory_id: str) -> Optional[dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM memories WHERE id = ?", (memory_id,)).fetchone()
    return _row_to_memory(row) if row else None


def update_memory(memory_id: str, updates: dict[str, Any]) -> Optional[dict[str, Any]]:
    existing = get_memory(memory_id)
    if not existing:
        return None
    content = (updates.get("content") if updates.get("content") is not None else existing["content"]).strip()
    category = updates.get("category") if updates.get("category") is not None else existing["category"]
    importance = updates.get("importance") if updates.get("importance") is not None else existing["importance"]
    approved = updates.get("approved") if updates.get("approved") is not None else existing["approved"]
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            "UPDATE memories SET content = ?, category = ?, importance = ?, approved = ?, updated_at = ? WHERE id = ?",
            (content, category, int(importance), int(bool(approved)), now, memory_id),
        )
    return get_memory(memory_id)


def delete_memory(memory_id: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM memories WHERE id = ?", (memory_id,))
    return cur.rowcount > 0


def clear_all_memories() -> int:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM memories")
    return cur.rowcount


# ============================================================
# Tasks
# ============================================================
def _row_to_task(r: Any) -> dict[str, Any]:
    return {
        "id": r["id"],
        "title": r["title"],
        "description": r["description"],
        "priority": r["priority"],
        "status": r["status"],
        "category": r["category"],
        "due_at": r["due_at"],
        "completed_at": r["completed_at"],
        "created_at": r["created_at"],
        "updated_at": r["updated_at"],
    }


def create_task(
    title: str,
    description: str = "",
    priority: str = "medium",
    status: str = "todo",
    category: str = "General",
    due_at: Optional[str] = None,
) -> dict[str, Any]:
    tid = _new_id()
    now = utc_now_iso()
    completed_at = now if status == "done" else None
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO tasks (id, title, description, priority, status, category, due_at, completed_at, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (tid, title.strip(), description.strip(), priority, status, (category or "General").strip(), due_at, completed_at, now, now),
        )
    return {
        "id": tid,
        "title": title.strip(),
        "description": description.strip(),
        "priority": priority,
        "status": status,
        "category": (category or "General").strip(),
        "due_at": due_at,
        "completed_at": completed_at,
        "created_at": now,
        "updated_at": now,
    }


def list_tasks(status: Optional[str] = None, priority: Optional[str] = None) -> list[dict[str, Any]]:
    clauses = []
    params: list[Any] = []
    if status:
        clauses.append("status = ?")
        params.append(status)
    if priority:
        clauses.append("priority = ?")
        params.append(priority)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with get_conn() as conn:
        rows = conn.execute(
            f"""
            SELECT * FROM tasks {where}
            ORDER BY
                CASE status WHEN 'done' THEN 2 WHEN 'in_progress' THEN 0 ELSE 1 END,
                CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
                CASE WHEN due_at IS NULL THEN 1 ELSE 0 END,
                due_at ASC,
                created_at DESC
            """,
            params,
        ).fetchall()
    return [_row_to_task(r) for r in rows]


def get_task(task_id: str) -> Optional[dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    return _row_to_task(row) if row else None


def update_task(task_id: str, updates: dict[str, Any]) -> Optional[dict[str, Any]]:
    existing = get_task(task_id)
    if not existing:
        return None
    title = updates.get("title", existing["title"]).strip() if updates.get("title") is not None else existing["title"]
    description = updates.get("description", existing["description"]) if updates.get("description") is not None else existing["description"]
    priority = updates.get("priority", existing["priority"]) or existing["priority"]
    status = updates.get("status", existing["status"]) or existing["status"]
    category = updates.get("category", existing["category"]) or "General"
    due_at = updates["due_at"] if "due_at" in updates else existing["due_at"]
    completed_at = existing["completed_at"]
    if status == "done" and not completed_at:
        completed_at = utc_now_iso()
    elif status != "done":
        completed_at = None
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            """
            UPDATE tasks
            SET title = ?, description = ?, priority = ?, status = ?, category = ?, due_at = ?, completed_at = ?, updated_at = ?
            WHERE id = ?
            """,
            (title, description, priority, status, category, due_at, completed_at, now, task_id),
        )
    return get_task(task_id)


def delete_task(task_id: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
    return cur.rowcount > 0


# ============================================================
# Reminders
# ============================================================
def _row_to_reminder(r: Any) -> dict[str, Any]:
    return {
        "id": r["id"],
        "title": r["title"],
        "notes": r["notes"],
        "remind_at": r["remind_at"],
        "timezone": r["timezone"],
        "recurrence": r["recurrence"],
        "active": bool(r["active"]),
        "triggered_at": r["triggered_at"],
        "acknowledged": bool(r["acknowledged"]),
        "task_id": r["task_id"],
        "created_at": r["created_at"],
        "updated_at": r["updated_at"],
    }


def create_reminder(
    title: str,
    remind_at: str,
    timezone: str = "UTC",
    recurrence: str = "none",
    notes: str = "",
    task_id: Optional[str] = None,
) -> dict[str, Any]:
    rid = _new_id()
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO reminders (id, title, notes, remind_at, timezone, recurrence, active, triggered_at, acknowledged, task_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 1, NULL, 0, ?, ?, ?)
            """,
            (rid, title.strip(), (notes or "").strip(), remind_at, timezone or "UTC", recurrence or "none", task_id, now, now),
        )
    return {
        "id": rid,
        "title": title.strip(),
        "notes": (notes or "").strip(),
        "remind_at": remind_at,
        "timezone": timezone or "UTC",
        "recurrence": recurrence or "none",
        "active": True,
        "triggered_at": None,
        "acknowledged": False,
        "task_id": task_id,
        "created_at": now,
        "updated_at": now,
    }


def list_reminders(active_only: bool = False) -> list[dict[str, Any]]:
    where = "WHERE active = 1" if active_only else ""
    with get_conn() as conn:
        rows = conn.execute(
            f"SELECT * FROM reminders {where} ORDER BY active DESC, remind_at ASC"
        ).fetchall()
    return [_row_to_reminder(r) for r in rows]


def get_reminder(reminder_id: str) -> Optional[dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM reminders WHERE id = ?", (reminder_id,)).fetchone()
    return _row_to_reminder(row) if row else None


def update_reminder(reminder_id: str, updates: dict[str, Any]) -> Optional[dict[str, Any]]:
    existing = get_reminder(reminder_id)
    if not existing:
        return None
    title = updates.get("title", existing["title"]).strip() if updates.get("title") is not None else existing["title"]
    notes = updates.get("notes", existing["notes"]) if updates.get("notes") is not None else existing["notes"]
    remind_at = updates.get("remind_at", existing["remind_at"]) or existing["remind_at"]
    timezone = updates.get("timezone", existing["timezone"]) or existing["timezone"]
    recurrence = updates.get("recurrence", existing["recurrence"]) or existing["recurrence"]
    active = updates.get("active", existing["active"])
    acknowledged = updates.get("acknowledged", existing["acknowledged"])
    triggered_at = updates["triggered_at"] if "triggered_at" in updates else existing["triggered_at"]
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            """
            UPDATE reminders
            SET title = ?, notes = ?, remind_at = ?, timezone = ?, recurrence = ?,
                active = ?, triggered_at = ?, acknowledged = ?, updated_at = ?
            WHERE id = ?
            """,
            (title, notes, remind_at, timezone, recurrence, int(bool(active)), triggered_at, int(bool(acknowledged)), now, reminder_id),
        )
    return get_reminder(reminder_id)


def delete_reminder(reminder_id: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM reminders WHERE id = ?", (reminder_id,))
    return cur.rowcount > 0


# ============================================================
# Uploaded Files
# ============================================================
def _row_to_file(r: Any) -> dict[str, Any]:
    return {
        "id": r["id"],
        "original_name": r["original_name"],
        "stored_name": r["stored_name"],
        "extension": r["extension"],
        "mime_type": r["mime_type"],
        "size_bytes": r["size_bytes"],
        "is_image": bool(r["is_image"]),
        "extracted_text": r["extracted_text"],
        "summary_hint": r["summary_hint"],
        "page_count": r["page_count"],
        "metadata": json.loads(r["metadata_json"] or "{}"),
        "created_at": r["created_at"],
    }


def create_uploaded_file(
    file_id: str,
    original_name: str,
    stored_name: str,
    extension: str,
    mime_type: str,
    size_bytes: int,
    is_image: bool,
    extracted_text: str,
    summary_hint: str,
    page_count: Optional[int] = None,
    metadata: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO uploaded_files (
                id, original_name, stored_name, extension, mime_type, size_bytes,
                is_image, extracted_text, summary_hint, page_count, metadata_json, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                file_id,
                original_name,
                stored_name,
                extension,
                mime_type,
                size_bytes,
                int(is_image),
                extracted_text,
                summary_hint,
                page_count,
                json.dumps(metadata or {}),
                now,
            ),
        )
    return {
        "id": file_id,
        "original_name": original_name,
        "stored_name": stored_name,
        "extension": extension,
        "mime_type": mime_type,
        "size_bytes": size_bytes,
        "is_image": is_image,
        "extracted_text": extracted_text,
        "summary_hint": summary_hint,
        "page_count": page_count,
        "metadata": metadata or {},
        "created_at": now,
    }


def get_uploaded_file(file_id: str) -> Optional[dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM uploaded_files WHERE id = ?", (file_id,)).fetchone()
    return _row_to_file(row) if row else None


def list_uploaded_files(limit: int = 50) -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM uploaded_files ORDER BY created_at DESC LIMIT ?", (limit,)
        ).fetchall()
    return [_row_to_file(r) for r in rows]


def delete_uploaded_file(file_id: str) -> Optional[dict[str, Any]]:
    existing = get_uploaded_file(file_id)
    if not existing:
        return None
    with get_conn() as conn:
        conn.execute("DELETE FROM uploaded_files WHERE id = ?", (file_id,))
    return existing
