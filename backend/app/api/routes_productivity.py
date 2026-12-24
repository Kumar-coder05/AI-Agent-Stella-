"""Task management and reminder scheduling endpoints (with SSE live notifications)."""

from __future__ import annotations

import asyncio
from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse

from app.database import repositories as repo
from app.models.schemas import ReminderCreate, ReminderUpdate, TaskCreate, TaskUpdate
from app.services.scheduler import parse_reminder_datetime, scheduler

router = APIRouter(prefix="/api", tags=["productivity"])


# --- Tasks ---
@router.get("/tasks")
async def list_tasks(status: Optional[str] = Query(default=None), priority: Optional[str] = Query(default=None)):
    return {"tasks": repo.list_tasks(status=status, priority=priority)}


@router.post("/tasks")
async def create_task(payload: TaskCreate):
    return repo.create_task(
        title=payload.title,
        description=payload.description or "",
        priority=payload.priority,
        status=payload.status,
        category=payload.category or "General",
        due_at=payload.due_at,
    )


@router.patch("/tasks/{task_id}")
async def update_task(task_id: str, payload: TaskUpdate):
    updated = repo.update_task(task_id, payload.model_dump(exclude_unset=True))
    if not updated:
        raise HTTPException(status_code=404, detail="Task not found.")
    return updated


@router.delete("/tasks/{task_id}")
async def delete_task(task_id: str):
    ok = repo.delete_task(task_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Task not found.")
    return {"deleted": True, "id": task_id}


# --- Reminders ---
@router.get("/reminders")
async def list_reminders(active_only: bool = Query(default=False)):
    return {"reminders": repo.list_reminders(active_only=active_only)}


@router.post("/reminders")
async def create_reminder(payload: ReminderCreate):
    try:
        due_utc = parse_reminder_datetime(payload.remind_at, payload.timezone)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid reminder date/time: {exc}") from exc

    return repo.create_reminder(
        title=payload.title,
        remind_at=due_utc.isoformat(),
        timezone=payload.timezone,
        recurrence=payload.recurrence,
        notes=payload.notes or "",
        task_id=payload.task_id,
    )


@router.patch("/reminders/{reminder_id}")
async def update_reminder(reminder_id: str, payload: ReminderUpdate):
    updates = payload.model_dump(exclude_unset=True)
    if "remind_at" in updates and updates["remind_at"] is not None:
        tz = updates.get("timezone") or (repo.get_reminder(reminder_id) or {}).get("timezone", "UTC")
        try:
            updates["remind_at"] = parse_reminder_datetime(updates["remind_at"], tz).isoformat()
            updates["triggered_at"] = None
            updates["acknowledged"] = False
            if "active" not in updates:
                updates["active"] = True
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid reminder date/time: {exc}") from exc
    updated = repo.update_reminder(reminder_id, updates)
    if not updated:
        raise HTTPException(status_code=404, detail="Reminder not found.")
    return updated


@router.delete("/reminders/{reminder_id}")
async def delete_reminder(reminder_id: str):
    ok = repo.delete_reminder(reminder_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Reminder not found.")
    return {"deleted": True, "id": reminder_id}


@router.get("/reminders/events")
async def reminder_events():
    """Server-Sent Events stream pushing due reminders in real time."""
    q = scheduler.subscribe()

    async def stream():
        try:
            yield ": connected\n\n"
            while True:
                try:
                    msg = await asyncio.wait_for(q.get(), timeout=20.0)
                    yield msg
                except asyncio.TimeoutError:
                    yield ": heartbeat\n\n"
        except asyncio.CancelledError:
            pass
        finally:
            scheduler.unsubscribe(q)

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive"},
    )
