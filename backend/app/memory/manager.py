"""Persistent memory extraction, relevance scoring, and conflict checking."""

from __future__ import annotations

import re
from typing import Any

from app.core.security import is_sensitive_memory_content
from app.database import repositories as repo

EXTRACTION_RULES: list[tuple[str, str, int]] = [
    (r"\bremember (?:that|this)?\s*[:,-]?\s*(.+)", "instruction", 4),
    (r"\b(?:please )?(?:always|never)\s+([^.?!]{6,140})", "instruction", 4),
    (r"\bmy name is\s+([A-Z][a-zA-Z' -]{1,40})", "personal", 3),
    (r"\bcall me\s+([A-Z][a-zA-Z' -]{1,40})", "communication", 3),
    (r"\bi (?:prefer|like|love)\s+([^.?!]{4,140})", "preference", 3),
    (r"\bi(?:'m| am) (?:working on|building|developing|studying|learning)\s+([^.?!]{4,140})", "project", 4),
    (r"\bmy goal is(?:\s+to)?\s+([^.?!]{4,140})", "goal", 4),
    (r"\bi speak\s+([^.?!]{3,80})", "communication", 3),
]

STOPWORDS = {
    "the", "a", "an", "and", "or", "is", "are", "was", "were", "to", "for", "of",
    "in", "on", "at", "with", "that", "this", "it", "i", "my", "me", "you", "your",
    "be", "have", "has", "do", "does", "can", "could", "would", "should", "about",
}


def _tokenize(text: str) -> set[str]:
    return {
        t for t in re.findall(r"[a-z0-9]+", text.lower())
        if len(t) > 2 and t not in STOPWORDS
    }


def extract_memory_candidates(text: str) -> list[dict[str, Any]]:
    """Identify candidate memories from a user message for consent-based saving.

    Never returns sensitive credentials, API keys, card numbers, or SSNs.
    """
    candidates: list[dict[str, Any]] = []
    seen: set[str] = set()
    existing = repo.list_memories(approved_only=False)
    existing_norm = {m["content"].lower().strip() for m in existing}

    for pattern, category, importance in EXTRACTION_RULES:
        for match in re.finditer(pattern, text, re.IGNORECASE):
            raw = match.group(0).strip().rstrip(".,;")
            if category == "instruction" and pattern.startswith(r"\bremember"):
                inner = match.group(1).strip().rstrip(".,;")
                if len(inner) >= 4:
                    raw = inner
            # Trim overly long captures
            if len(raw) > 200:
                raw = raw[:200].rsplit(" ", 1)[0]
            norm = raw.lower()
            if len(raw) < 5 or norm in seen or norm in existing_norm:
                continue
            sensitive, _ = is_sensitive_memory_content(raw)
            if sensitive:
                continue
            seen.add(norm)
            candidates.append(
                {
                    "content": raw[0].upper() + raw[1:],
                    "category": category,
                    "importance": importance,
                }
            )
            if len(candidates) >= 3:
                return candidates

    return candidates


def retrieve_relevant_memories(query: str, limit: int = 12) -> list[dict[str, Any]]:
    """Score approved memories by lexical overlap + importance + recency."""
    approved = repo.list_memories(approved_only=True)
    if not approved:
        return []

    query_tokens = _tokenize(query)
    scored: list[tuple[float, dict[str, Any]]] = []
    for mem in approved:
        mem_tokens = _tokenize(mem["content"])
        overlap = len(query_tokens & mem_tokens)
        base = mem["importance"] * 1.2
        # Always include high-importance communication/instruction memories
        if mem["category"] in {"instruction", "communication"} and mem["importance"] >= 4:
            base += 3.0
        score = base + (overlap * 3.5)
        scored.append((score, mem))

    scored.sort(key=lambda item: item[0], reverse=True)
    return [m for _, m in scored[:limit]]


def detect_potential_conflicts(content: str, category: str) -> list[dict[str, Any]]:
    """Find existing memories in the same category with high topic overlap that might conflict."""
    existing = repo.list_memories(category=category, approved_only=True)
    new_tokens = _tokenize(content)
    if not new_tokens:
        return []
    conflicts: list[dict[str, Any]] = []
    for mem in existing:
        if mem["content"].strip().lower() == content.strip().lower():
            continue
        mem_tokens = _tokenize(mem["content"])
        if not mem_tokens:
            continue
        overlap_ratio = len(new_tokens & mem_tokens) / max(1, min(len(new_tokens), len(mem_tokens)))
        if overlap_ratio >= 0.55:
            conflicts.append(mem)
    return conflicts[:3]


def format_memories_for_prompt(memories: list[dict[str, Any]]) -> str:
    if not memories:
        return ""
    lines = ["User-approved long-term memories (use naturally only when relevant):"]
    for m in memories:
        lines.append(f"- [{m['category']}] {m['content']}")
    return "\n".join(lines)
