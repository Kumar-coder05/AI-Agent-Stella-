"""Safe Gemini function-calling tools for STELLA (no arbitrary code execution)."""

from __future__ import annotations

import ast
import math
import operator
from datetime import datetime, timezone
from typing import Any
from zoneinfo import ZoneInfo

from app.core.security import is_sensitive_memory_content
from app.database import repositories as repo
from app.memory.manager import retrieve_relevant_memories
from app.services.scheduler import parse_reminder_datetime
from app.services.search import perform_web_search

# Safe mathematical AST evaluator
_SAFE_BINOPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}
_SAFE_UNARYOPS = {ast.UAdd: operator.pos, ast.USub: operator.neg}
_SAFE_FUNCS = {
    "abs": abs,
    "round": round,
    "sqrt": math.sqrt,
    "sin": math.sin,
    "cos": math.cos,
    "tan": math.tan,
    "asin": math.asin,
    "acos": math.acos,
    "atan": math.atan,
    "log": math.log,
    "log10": math.log10,
    "log2": math.log2,
    "exp": math.exp,
    "ceil": math.ceil,
    "floor": math.floor,
    "factorial": lambda x: math.factorial(int(x)) if 0 <= int(x) <= 100 else (_ for _ in ()).throw(ValueError("factorial range 0..100")),
    "pi": math.pi,
    "e": math.e,
}


def safe_calculate(expression: str) -> dict[str, Any]:
    """Safely evaluate basic arithmetic/scientific expressions using AST (never eval())."""
    if len(expression) > 200:
        return {"error": "Expression is too long."}

    def _eval(node: ast.AST) -> float:
        if isinstance(node, ast.Expression):
            return _eval(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
            return float(node.value)
        if isinstance(node, ast.Name) and node.id in {"pi", "e"}:
            return float(_SAFE_FUNCS[node.id])
        if isinstance(node, ast.BinOp) and type(node.op) in _SAFE_BINOPS:
            left = _eval(node.left)
            right = _eval(node.right)
            if isinstance(node.op, ast.Pow) and abs(right) > 1000:
                raise ValueError("Exponent too large.")
            return float(_SAFE_BINOPS[type(node.op)](left, right))
        if isinstance(node, ast.UnaryOp) and type(node.op) in _SAFE_UNARYOPS:
            return float(_SAFE_UNARYOPS[type(node.op)](_eval(node.operand)))
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
            fn = _SAFE_FUNCS.get(node.func.id)
            if callable(fn):
                args = [_eval(a) for a in node.args]
                return float(fn(*args))
        raise ValueError(f"Unsupported expression element: {type(node).__name__}")

    try:
        cleaned = expression.replace("^", "**").strip()
        tree = ast.parse(cleaned, mode="eval")
        result = _eval(tree)
        if math.isfinite(result) and result.is_integer():
            return {"expression": expression, "result": int(result)}
        return {"expression": expression, "result": result}
    except Exception as exc:
        return {"expression": expression, "error": f"Could not evaluate expression: {exc}"}


def get_tool_declarations() -> list[dict[str, Any]]:
    """Return JSON-schema function declarations for Gemini function calling."""
    return [
        {
            "name": "web_search",
            "description": "Search the live web for current information, recent news, documentation, or facts. Returns titled links and snippets.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Concise search query."},
                    "max_results": {"type": "integer", "description": "Number of results (1-8)."},
                },
                "required": ["query"],
            },
        },
        {
            "name": "create_task",
            "description": "Create a real persistent task in the user's Task Manager.",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {"type": "string", "description": "Short task title."},
                    "description": {"type": "string", "description": "Optional details."},
                    "priority": {"type": "string", "enum": ["low", "medium", "high", "urgent"]},
                    "category": {"type": "string", "description": "Category such as Work, Study, Personal."},
                    "due_at": {"type": "string", "description": "Optional ISO-8601 due date/time."},
                },
                "required": ["title"],
            },
        },
        {
            "name": "list_tasks",
            "description": "List the user's current tasks, optionally filtered by status.",
            "parameters": {
                "type": "object",
                "properties": {
                    "status": {"type": "string", "enum": ["todo", "in_progress", "done"]},
                },
            },
        },
        {
            "name": "create_reminder",
            "description": "Schedule a real persistent reminder that will notify the user at the specified date/time. Only call this when the date and time are clear.",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {"type": "string", "description": "What to remind the user about."},
                    "remind_at": {"type": "string", "description": "ISO-8601 date-time string, e.g. 2026-12-25T19:00:00+05:30."},
                    "timezone": {"type": "string", "description": "IANA timezone name, e.g. Asia/Kolkata or UTC."},
                    "recurrence": {"type": "string", "enum": ["none", "daily", "weekly", "monthly"]},
                    "notes": {"type": "string", "description": "Optional additional note."},
                },
                "required": ["title", "remind_at"],
            },
        },
        {
            "name": "list_reminders",
            "description": "List the user's scheduled reminders.",
            "parameters": {
                "type": "object",
                "properties": {
                    "active_only": {"type": "boolean"},
                },
            },
        },
        {
            "name": "save_memory",
            "description": "Save an explicit, non-sensitive user preference, goal, ongoing project, or instruction to long-term memory ONLY when the user explicitly asks to remember it. Never save passwords, API keys, SSNs, or payment info.",
            "parameters": {
                "type": "object",
                "properties": {
                    "content": {"type": "string", "description": "Concise fact or preference to remember."},
                    "category": {
                        "type": "string",
                        "enum": ["preference", "communication", "project", "goal", "instruction", "context", "personal"],
                    },
                    "importance": {"type": "integer", "description": "1 (low) to 5 (critical)."},
                },
                "required": ["content", "category"],
            },
        },
        {
            "name": "recall_memories",
            "description": "Search the user's approved long-term memories for relevant context.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string"},
                },
                "required": ["query"],
            },
        },
        {
            "name": "calculate",
            "description": "Safely evaluate arithmetic or scientific math expressions accurately.",
            "parameters": {
                "type": "object",
                "properties": {
                    "expression": {"type": "string", "description": "Math expression, e.g. sqrt(144) + 25*4."},
                },
                "required": ["expression"],
            },
        },
        {
            "name": "get_current_datetime",
            "description": "Get the exact current date, time, day of week, and UTC offset for the user's timezone.",
            "parameters": {
                "type": "object",
                "properties": {
                    "timezone": {"type": "string", "description": "IANA timezone name, e.g. UTC or Asia/Kolkata."},
                },
            },
        },
    ]


async def execute_tool(
    name: str,
    args: dict[str, Any],
    default_timezone: str = "UTC",
    memory_enabled: bool = True,
    conversation_id: str | None = None,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Execute a declared tool safely and return (tool_output, extracted_sources)."""
    sources: list[dict[str, Any]] = []

    if name == "web_search":
        query = str(args.get("query", "")).strip()
        max_results = max(1, min(8, int(args.get("max_results", 5) or 5)))
        res = await perform_web_search(query, max_results=max_results)
        for item in res.get("results", []):
            if item.get("url"):
                sources.append(
                    {
                        "title": item.get("title") or item["url"],
                        "url": item["url"],
                        "snippet": item.get("snippet", ""),
                        "provider": item.get("provider", res.get("provider", "web")),
                    }
                )
        return res, sources

    if name == "create_task":
        title = str(args.get("title", "")).strip()
        if not title:
            return {"error": "Task title is required."}, sources
        task = repo.create_task(
            title=title,
            description=str(args.get("description") or ""),
            priority=str(args.get("priority") or "medium"),
            category=str(args.get("category") or "General"),
            due_at=args.get("due_at"),
        )
        return {"created": True, "task": task}, sources

    if name == "list_tasks":
        tasks = repo.list_tasks(status=args.get("status"))
        return {"count": len(tasks), "tasks": tasks[:25]}, sources

    if name == "create_reminder":
        title = str(args.get("title", "")).strip()
        remind_at_raw = str(args.get("remind_at", "")).strip()
        tz = str(args.get("timezone") or default_timezone or "UTC")
        if not title or not remind_at_raw:
            return {"error": "Both title and remind_at are required."}, sources
        try:
            dt_utc = parse_reminder_datetime(remind_at_raw, tz)
        except Exception as exc:
            return {"error": f"Invalid remind_at date/time '{remind_at_raw}': {exc}"}, sources
        rem = repo.create_reminder(
            title=title,
            remind_at=dt_utc.isoformat(),
            timezone=tz,
            recurrence=str(args.get("recurrence") or "none"),
            notes=str(args.get("notes") or ""),
        )
        return {"created": True, "reminder": rem}, sources

    if name == "list_reminders":
        rems = repo.list_reminders(active_only=bool(args.get("active_only", False)))
        return {"count": len(rems), "reminders": rems[:25]}, sources

    if name == "save_memory":
        if not memory_enabled:
            return {"saved": False, "reason": "Memory is currently paused by the user in Memory Center."}, sources
        content = str(args.get("content", "")).strip()
        sensitive, label = is_sensitive_memory_content(content)
        if sensitive:
            return {
                "saved": False,
                "reason": f"Blocked from saving sensitive information ({label}). Stella never stores credentials or private numbers in long-term memory.",
            }, sources
        mem = repo.create_memory(
            content=content,
            category=str(args.get("category") or "preference"),
            importance=max(1, min(5, int(args.get("importance", 3) or 3))),
            approved=True,
            source_conversation_id=conversation_id,
        )
        return {"saved": True, "memory": mem}, sources

    if name == "recall_memories":
        if not memory_enabled:
            return {"memories": [], "note": "Memory is currently paused by the user."}, sources
        mems = retrieve_relevant_memories(str(args.get("query", "")), limit=10)
        return {"count": len(mems), "memories": mems}, sources

    if name == "calculate":
        return safe_calculate(str(args.get("expression", ""))), sources

    if name == "get_current_datetime":
        tz_name = str(args.get("timezone") or default_timezone or "UTC")
        try:
            tz = ZoneInfo(tz_name)
        except Exception:
            tz = timezone.utc
            tz_name = "UTC"
        now = datetime.now(tz)
        return {
            "iso": now.isoformat(),
            "date": now.strftime("%Y-%m-%d"),
            "time": now.strftime("%H:%M:%S"),
            "weekday": now.strftime("%A"),
            "timezone": tz_name,
        }, sources

    return {"error": f"Unknown tool: {name}"}, sources
