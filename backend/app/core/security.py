"""Security utilities: rate limiting, input sanitization, upload & URL validation."""

from __future__ import annotations

import ipaddress
import re
import socket
import threading
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Deque, Dict
from urllib.parse import urlparse

from fastapi import HTTPException, Request, status

ALLOWED_UPLOAD_EXTENSIONS = {
    ".pdf",
    ".docx",
    ".txt",
    ".md",
    ".csv",
    ".xlsx",
    ".xls",
    ".pptx",
    ".json",
    ".py",
    ".js",
    ".ts",
    ".tsx",
    ".jsx",
    ".java",
    ".c",
    ".cpp",
    ".h",
    ".css",
    ".html",
    ".sql",
    ".xml",
    ".yaml",
    ".yml",
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".gif",
    ".bmp",
}

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"}

SAFE_MIME_PREFIXES = (
    "image/",
    "text/",
    "application/pdf",
    "application/vnd.openxmlformats-officedocument",
    "application/vnd.ms-excel",
    "application/json",
    "application/octet-stream",
    "application/xml",
)


class RateLimiter:
    """Thread-safe sliding window rate limiter keyed by client IP."""

    def __init__(self, max_requests: int = 60, window_seconds: int = 60) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            dq = self._hits[key]
            while dq and dq[0] < cutoff:
                dq.popleft()
            if len(dq) >= self.max_requests:
                retry_after = max(1, int(self.window_seconds - (now - dq[0])))
                return False, retry_after
            dq.append(now)
            return True, 0


def sanitize_filename(name: str) -> str:
    """Strip path traversal components and keep a safe filename."""
    base = Path(name).name
    cleaned = re.sub(r"[^A-Za-z0-9._ \-()]", "_", base).strip()
    if not cleaned or cleaned in {".", ".."}:
        return "uploaded_file"
    return cleaned[:180]


def validate_upload_extension(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_UPLOAD_EXTENSIONS:
        allowed_list = ", ".join(sorted(ALLOWED_UPLOAD_EXTENSIONS))
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext or 'none'}'. Allowed extensions: {allowed_list}",
        )
    return ext


def is_localhost_request(request: Request) -> bool:
    client = request.client
    if not client or not client.host:
        return False
    host = client.host.lower()
    return host in {"127.0.0.1", "::1", "localhost", "testclient"}


def validate_public_url(url: str) -> str:
    """Validate that a URL uses http(s) and does not resolve to private/loopback IPs (SSRF guard)."""
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise ValueError("Only valid http/https URLs are allowed.")

    hostname = parsed.hostname.lower()
    if hostname in {"localhost", "0.0.0.0"} or hostname.endswith(".local"):
        raise ValueError("Access to local network addresses is blocked.")

    try:
        infos = socket.getaddrinfo(hostname, None)
    except socket.gaierror as exc:
        raise ValueError(f"Could not resolve host '{hostname}'.") from exc

    for info in infos:
        ip_str = info[4][0]
        ip = ipaddress.ip_address(ip_str)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved:
            raise ValueError("Access to private or internal IP addresses is blocked.")

    return parsed.geturl()


def sanitize_text_for_log(text: str, max_len: int = 120) -> str:
    """Redact potential API key patterns before logging."""
    redacted = re.sub(r"AIza[0-9A-Za-z\-_]{20,}", "[REDACTED_KEY]", text)
    redacted = re.sub(r"(sk|tvly)-[0-9A-Za-z\-_]{16,}", "[REDACTED_KEY]", redacted)
    return redacted[:max_len]


def is_sensitive_memory_content(text: str) -> tuple[bool, str | None]:
    """Detect high-sensitivity secrets that must not be silently stored in long-term memory."""
    patterns = [
        (r"\b(?:password|passcode|pin\s*code)\s*(?:is|:|=)\s*\S+", "password or passcode"),
        (r"AIza[0-9A-Za-z\-_]{20,}", "API key"),
        (r"\b(?:sk|pk|tvly)-[0-9A-Za-z\-_]{16,}\b", "API key"),
        (r"\b\d{3}-\d{2}-\d{4}\b", "possible SSN"),
        (r"\b(?:\d[ -]*?){13,16}\b", "possible payment card number"),
        (r"-----BEGIN [A-Z ]*PRIVATE KEY-----", "private cryptographic key"),
    ]
    for pattern, label in patterns:
        if re.search(pattern, text, re.IGNORECASE):
            return True, label
    return False, None
