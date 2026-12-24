"""Background asyncio reminder scheduler with SSE broadcast support."""

from __future__ import annotations

import asyncio
import contextlib
import json
from datetime import datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

from dateutil import parser as date_parser
from dateutil.relativedelta import relativedelta

from app.database import repositories as repo


def parse_reminder_datetime(raw: str, tz_name: str = "UTC") -> datetime:
    """Parse an ISO/natural datetime string into a timezone-aware UTC datetime."""
    dt = date_parser.parse(raw)
    if dt.tzinfo is None:
        try:
            tz = ZoneInfo(tz_name)
        except Exception:
            tz = timezone.utc
        dt = dt.replace(tzinfo=tz)
    return dt.astimezone(timezone.utc)


def compute_next_occurrence(current_utc: datetime, recurrence: str) -> datetime | None:
    if recurrence == "daily":
        return current_utc + timedelta(days=1)
    if recurrence == "weekly":
        return current_utc + timedelta(weeks=1)
    if recurrence == "monthly":
        return current_utc + relativedelta(months=1)
    return None


class ReminderScheduler:
    """Checks due reminders periodically, updates persistence, and pushes events to SSE listeners."""

    def __init__(self, poll_interval_seconds: float = 5.0) -> None:
        self.poll_interval_seconds = poll_interval_seconds
        self._task: asyncio.Task[None] | None = None
        self._stop_event = asyncio.Event()
        self._subscribers: set[asyncio.Queue[str]] = set()

    def subscribe(self) -> asyncio.Queue[str]:
        q: asyncio.Queue[str] = asyncio.Queue(maxsize=32)
        self._subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue[str]) -> None:
        self._subscribers.discard(q)

    def _broadcast(self, event_type: str, payload: dict[str, Any]) -> None:
        msg = f"event: {event_type}\ndata: {json.dumps(payload)}\n\n"
        dead: list[asyncio.Queue[str]] = []
        for q in self._subscribers:
            try:
                q.put_nowait(msg)
            except asyncio.QueueFull:
                dead.append(q)
        for q in dead:
            self._subscribers.discard(q)

    def check_due_reminders(self, now_utc: datetime | None = None) -> list[dict[str, Any]]:
        """Evaluate active reminders and fire any that are due."""
        now = now_utc or datetime.now(timezone.utc)
        fired: list[dict[str, Any]] = []
        for rem in repo.list_reminders(active_only=True):
            try:
                due_utc = parse_reminder_datetime(rem["remind_at"], rem.get("timezone", "UTC"))
            except Exception:
                continue

            # If already triggered and not recurring, wait for user acknowledge
            if rem.get("triggered_at") and rem.get("recurrence", "none") == "none":
                continue

            if due_utc <= now:
                triggered_iso = now.isoformat()
                next_dt = compute_next_occurrence(due_utc, rem.get("recurrence", "none"))
                # Advance recurring reminders strictly into the future
                while next_dt is not None and next_dt <= now:
                    next_dt = compute_next_occurrence(next_dt, rem["recurrence"])

                if next_dt is not None:
                    updated = repo.update_reminder(
                        rem["id"],
                        {
                            "remind_at": next_dt.isoformat(),
                            "triggered_at": triggered_iso,
                            "acknowledged": False,
                            "active": True,
                        },
                    )
                else:
                    updated = repo.update_reminder(
                        rem["id"],
                        {
                            "triggered_at": triggered_iso,
                            "acknowledged": False,
                            "active": False,
                        },
                    )
                if updated:
                    fired.append(updated)
                    self._broadcast("reminder_due", updated)
        return fired

    async def _loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                self.check_due_reminders()
            except Exception:
                pass
            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=self.poll_interval_seconds)
            except asyncio.TimeoutError:
                continue

    def start(self) -> None:
        if self._task is None or self._task.done():
            self._stop_event.clear()
            self._task = asyncio.create_task(self._loop())

    async def stop(self) -> None:
        self._stop_event.set()
        if self._task:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task
            self._task = None


scheduler = ReminderScheduler()
