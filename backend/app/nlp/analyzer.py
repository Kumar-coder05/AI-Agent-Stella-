"""Lightweight local NLP pipeline for intent recognition, entity extraction, and context hints."""

from __future__ import annotations

import re
from typing import Any

INTENT_PATTERNS: list[tuple[str, list[str]]] = [
    ("task_creation", [r"\bremind me\b", r"\bset a reminder\b", r"\badd (?:a )?task\b", r"\bcreate (?:a )?task\b", r"\btodo\b", r"\bto-do\b", r"\bdon'?t forget\b"]),
    ("planning", [r"\bplan my\b", r"\bschedule\b", r"\bitinerary\b", r"\broadmap\b", r"\bstudy plan\b", r"\bstep[- ]by[- ]step plan\b"]),
    ("coding", [r"\bdebug\b", r"\brefactor\b", r"\bcode\b", r"\bfunction\b", r"\bpython\b", r"\bjavascript\b", r"\btypescript\b", r"\bjava\b", r"\bc\+\+\b", r"\bsql\b", r"\breact\b", r"\balgorithm\b", r"\bbug\b", r"\btraceback\b", r"\bstack trace\b", r"\bcompile\b", r"```"]),
    ("research", [r"\bsearch(?: the web)?\b", r"\blook up\b", r"\blatest\b", r"\bcurrent news\b", r"\btoday'?s\b", r"\brecent\b", r"\bwho won\b", r"\bprice of\b", r"\bweather in\b", r"\b202[5-9]\b", r"\bcompare\b", r"\bdocumentation\b"]),
    ("translation", [r"\btranslate\b", r"\bin (?:spanish|french|german|japanese|chinese|hindi|telugu|tamil|korean|arabic|italian|portuguese|russian)\b", r"\bhow do you say\b"]),
    ("document_analysis", [r"\bdocument\b", r"\bpdf\b", r"\bspreadsheet\b", r"\bexcel\b", r"\bcsv\b", r"\battached file\b", r"\bprevious file\b", r"\bthis file\b", r"\bpptx\b", r"\bdocx\b", r"\bimage\b", r"\bscreenshot\b", r"\bchart\b", r"\bdiagram\b"]),
    ("summary", [r"\bsummariz(?:e|e this)\b", r"\btl;?dr\b", r"\bkey takeaways\b", r"\bbrief overview\b", r"\bmake it shorter\b", r"\bcondense\b"]),
    ("explanation", [r"\bexplain\b", r"\bwhat is\b", r"\bhow does\b", r"\bwhy does\b", r"\belaborate\b", r"\bin simple terms\b", r"\bbreak (?:it|this) down\b"]),
    ("memory_request", [r"\bremember (?:this|that)\b", r"\bkeep in mind\b", r"\bfor next time\b", r"\bmy name is\b", r"\bi prefer\b", r"\bi am working on\b"]),
    ("calculation", [r"\bcalculate\b", r"\bcompute\b", r"\bsolve\b", r"\bconvert \d+\b", r"\b\d+\s*[\+\-\*/\^]\s*\d+\b"]),
    ("question", [r"\?$", r"\bwho\b", r"\bwhat\b", r"\bwhen\b", r"\bwhere\b", r"\bwhy\b", r"\bhow\b", r"\bcan you\b"]),
    ("casual", [r"^(?:hi|hello|hey|good morning|good afternoon|good evening|thanks|thank you|bye|how are you|who are you)\b"]),
]

TECH_TERMS = {
    "python", "java", "javascript", "typescript", "react", "vite", "tailwind",
    "fastapi", "node", "sql", "sqlite", "postgresql", "docker", "kubernetes",
    "api", "rest", "graphql", "websocket", "sse", "json", "html", "css", "c++",
    "git", "gemini", "llm", "rag", "electron", "tauri", "three.js", "webgl",
    "pandas", "numpy", "pytorch", "tensorflow", "aws", "gcp", "azure", "linux",
}

CONTEXT_REFERENCE_PATTERNS = [
    ("repeat_or_clarify", r"\b(explain that again|say that again|clarify that|what do you mean)\b"),
    ("shorten", r"\b(make it shorter|shorter|more concise|briefly|tl;?dr)\b"),
    ("continue", r"\b(continue|keep going|where we stopped|next part|go on)\b"),
    ("compare", r"\b(compare these|compare those|difference between them|both of them)\b"),
    ("previous_file", r"\b(previous file|that file|the document|that pdf|the image|that screenshot|above file)\b"),
    ("remember", r"\b(remember this|remember that|save this|for next time)\b"),
]


def detect_intent(text: str, has_files: bool = False) -> tuple[str, list[str]]:
    lower = text.strip().lower()
    matched: list[str] = []
    for intent, patterns in INTENT_PATTERNS:
        if any(re.search(p, lower) for p in patterns):
            matched.append(intent)
    if has_files and "document_analysis" not in matched:
        matched.insert(0, "document_analysis")
    if not matched:
        matched.append("general")
    return matched[0], matched


def extract_entities(text: str) -> dict[str, list[str]]:
    entities: dict[str, list[str]] = {
        "dates": [],
        "times": [],
        "numbers": [],
        "urls": [],
        "tech_terms": [],
        "capitalized_phrases": [],
    }

    # Dates (relative + ISO + written month)
    date_matches = re.findall(
        r"\b(?:today|tomorrow|yesterday|tonight|next\s+(?:week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|"
        r"\d{4}-\d{2}-\d{2}|"
        r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,?\s*\d{4})?)\b",
        text,
        re.IGNORECASE,
    )
    entities["dates"] = list(dict.fromkeys(m.strip() for m in date_matches))[:8]

    # Times
    time_matches = re.findall(
        r"\b(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)\b|\b(?:[01]?\d|2[0-3]):[0-5]\d\b",
        text,
        re.IGNORECASE,
    )
    entities["times"] = list(dict.fromkeys(m.strip() for m in time_matches))[:6]

    # Numbers (exclude tiny standalone punctuation artifacts)
    num_matches = re.findall(r"\b\d+(?:\.\d+)?%?\b", text)
    entities["numbers"] = list(dict.fromkeys(num_matches))[:10]

    # URLs
    url_matches = re.findall(r"https?://[^\s<>\"']+", text)
    entities["urls"] = list(dict.fromkeys(url_matches))[:5]

    # Tech terms
    lower_tokens = set(re.findall(r"[a-z0-9\+\.#]+", text.lower()))
    entities["tech_terms"] = sorted(t for t in TECH_TERMS if t in lower_tokens)[:10]

    # Potential people/organizations/locations (multi-word capitalized sequences not at sentence start)
    cap_matches = re.findall(r"(?<=[a-z,]\s)([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})", text)
    skip = {"I", "Stella", "Today", "Tomorrow", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"}
    entities["capitalized_phrases"] = list(
        dict.fromkeys(m.strip() for m in cap_matches if m.strip() not in skip)
    )[:8]

    return entities


def detect_context_references(text: str) -> list[str]:
    lower = text.lower()
    return [label for label, pat in CONTEXT_REFERENCE_PATTERNS if re.search(pat, lower)]


def detect_script_language(text: str) -> str:
    """Lightweight Unicode script heuristic (Gemini handles full multilingual nuance)."""
    if re.search(r"[\u0900-\u097F]", text):
        return "hi"
    if re.search(r"[\u0C00-\u0C7F]", text):
        return "te"
    if re.search(r"[\u0B80-\u0BFF]", text):
        return "ta"
    if re.search(r"[\u3040-\u30FF]", text):
        return "ja"
    if re.search(r"[\u4E00-\u9FFF]", text):
        return "zh"
    if re.search(r"[\uAC00-\uD7AF]", text):
        return "ko"
    if re.search(r"[\u0600-\u06FF]", text):
        return "ar"
    if re.search(r"[\u0400-\u04FF]", text):
        return "ru"
    return "en-or-latin"


def should_suggest_web_search(text: str, intents: list[str]) -> bool:
    if "research" in intents:
        return True
    lower = text.lower()
    triggers = [
        "current ", "latest ", "news about", "right now", "today", "this week",
        "search for", "google ", "look up", "recent ", "up to date", "release date",
    ]
    return any(t in lower for t in triggers)


def analyze_message(text: str, has_files: bool = False) -> dict[str, Any]:
    primary_intent, intents = detect_intent(text, has_files=has_files)
    entities = extract_entities(text)
    references = detect_context_references(text)
    language_hint = detect_script_language(text)
    return {
        "primary_intent": primary_intent,
        "intents": intents,
        "entities": entities,
        "context_references": references,
        "language_hint": language_hint,
        "suggests_web_search": should_suggest_web_search(text, intents),
    }
