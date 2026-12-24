"""Configuration management for STELLA backend."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv, set_key
from pydantic import BaseModel, Field

BACKEND_DIR = Path(__file__).resolve().parents[2]
ENV_FILE = BACKEND_DIR / ".env"

# Load backend/.env if present (do not override already-set OS env vars)
if ENV_FILE.exists():
    load_dotenv(ENV_FILE, override=False)


DEFAULT_GEMINI_MODEL = "gemini-3.7-flash"
FALLBACK_GEMINI_MODEL = "gemini-3.5-flash-lite"

# Models known to be deprecated/unavailable for new Gemini API keys
LEGACY_MODEL_REPLACEMENTS: dict[str, str] = {
    "gemini-2.5-flash": "gemini-3.7-flash",
    "gemini-2.5-flash-lite": "gemini-3.5-flash-lite",
    "gemini-2.5-pro": "gemini-3.7-flash",
    "gemini-2.0-flash": "gemini-3.7-flash",
    "gemini-2.0-flash-lite": "gemini-3.5-flash-lite",
    "gemini-1.5-flash": "gemini-3.7-flash",
    "gemini-1.5-pro": "gemini-3.7-flash",
}

ALLOWED_GEMINI_MODELS = [
    {
        "id": "gemini-3.7-flash",
        "name": "Gemini 3.7 Flash",
        "description": "Default high-capability model for reasoning, coding, research, and multimodal analysis.",
        "supports_vision": True,
        "supports_tools": True,
    },
    {
        "id": "gemini-3.5-flash-lite",
        "name": "Gemini 3.5 Flash-Lite",
        "description": "Ultra-fast, reliable fallback model for chat, tools, and voice.",
        "supports_vision": True,
        "supports_tools": True,
    },
    {
        "id": "gemini-3.5-flash",
        "name": "Gemini 3.5 Flash",
        "description": "Balanced multimodal model for deeper reasoning and agentic workflows.",
        "supports_vision": True,
        "supports_tools": True,
    },
    {
        "id": "gemini-3.6-flash",
        "name": "Gemini 3.6 Flash",
        "description": "Enhanced reasoning and multi-step tool orchestration.",
        "supports_vision": True,
        "supports_tools": True,
    },
    {
        "id": "gemini-3.8-flash",
        "name": "Gemini 3.8 Flash",
        "description": "Latest Flash generation for deep reasoning and multimodal tasks.",
        "supports_vision": True,
        "supports_tools": True,
    },
]


def normalize_gemini_model(model_id: str | None) -> str:
    cleaned = (model_id or "").strip().removeprefix("models/")
    if not cleaned:
        return DEFAULT_GEMINI_MODEL
    return LEGACY_MODEL_REPLACEMENTS.get(cleaned, cleaned)


class Settings(BaseModel):
    gemini_api_key: str = Field(default="")
    gemini_model: str = Field(default=DEFAULT_GEMINI_MODEL)
    gemini_temperature: float = Field(default=0.7, ge=0.0, le=2.0)
    gemini_max_output_tokens: int = Field(default=4096, ge=256, le=65536)
    gemini_use_search_grounding: bool = Field(default=False)

    host: str = Field(default="127.0.0.1")
    port: int = Field(default=8000)
    env: str = Field(default="development")
    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://127.0.0.1:4173",
            "app://stella",
        ]
    )

    db_path: Path = Field(default=BACKEND_DIR / "data" / "stella.db")
    upload_dir: Path = Field(default=BACKEND_DIR / "data" / "uploads")
    max_upload_mb: int = Field(default=25, ge=1, le=100)

    tavily_api_key: str = Field(default="")
    serper_api_key: str = Field(default="")

    rate_limit_per_minute: int = Field(default=60, ge=5, le=1000)
    allow_runtime_key_update: bool = Field(default=True)
    default_timezone: str = Field(default="UTC")


def _parse_bool(val: str | None, default: bool = False) -> bool:
    if val is None:
        return default
    return val.strip().lower() in {"1", "true", "yes", "on"}


def _resolve_path(raw: str | None, fallback: Path) -> Path:
    if not raw:
        return fallback
    p = Path(raw)
    if not p.is_absolute():
        return (BACKEND_DIR / p).resolve()
    return p


def load_settings() -> Settings:
    origins_raw = os.getenv(
        "STELLA_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173,app://stella",
    )
    origins = [o.strip() for o in origins_raw.split(",") if o.strip()]

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if api_key == "your_gemini_api_key_here":
        api_key = ""

    raw_model = os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL)
    model_id = normalize_gemini_model(raw_model)

    return Settings(
        gemini_api_key=api_key,
        gemini_model=model_id,
        gemini_temperature=float(os.getenv("GEMINI_TEMPERATURE", "0.7")),
        gemini_max_output_tokens=int(os.getenv("GEMINI_MAX_OUTPUT_TOKENS", "4096")),
        gemini_use_search_grounding=_parse_bool(os.getenv("GEMINI_USE_SEARCH_GROUNDING"), False),
        host=os.getenv("STELLA_HOST", "127.0.0.1"),
        port=int(os.getenv("STELLA_PORT", "8000")),
        env=os.getenv("STELLA_ENV", "development"),
        cors_origins=origins,
        db_path=_resolve_path(os.getenv("STELLA_DB_PATH"), BACKEND_DIR / "data" / "stella.db"),
        upload_dir=_resolve_path(os.getenv("STELLA_UPLOAD_DIR"), BACKEND_DIR / "data" / "uploads"),
        max_upload_mb=int(os.getenv("STELLA_MAX_UPLOAD_MB", "25")),
        tavily_api_key=os.getenv("TAVILY_API_KEY", "").strip(),
        serper_api_key=os.getenv("SERPER_API_KEY", "").strip(),
        rate_limit_per_minute=int(os.getenv("STELLA_RATE_LIMIT_PER_MINUTE", "60")),
        allow_runtime_key_update=_parse_bool(os.getenv("STELLA_ALLOW_RUNTIME_KEY_UPDATE"), True),
        default_timezone=os.getenv("STELLA_DEFAULT_TIMEZONE", "UTC").strip() or "UTC",
    )


_settings: Settings = load_settings()


def get_settings() -> Settings:
    return _settings


def mask_secret(secret: str) -> Optional[str]:
    if not secret:
        return None
    if len(secret) <= 8:
        return "••••"
    return f"{secret[:4]}••••{secret[-4:]}"


def update_runtime_api_key(key_name: str, value: str, persist_to_env: bool = True) -> None:
    """Update an API key in backend memory and optionally persist to backend/.env."""
    allowed = {"GEMINI_API_KEY", "TAVILY_API_KEY", "SERPER_API_KEY"}
    if key_name not in allowed:
        raise ValueError(f"Unsupported key: {key_name}")
    cleaned = value.strip()
    os.environ[key_name] = cleaned

    global _settings
    data = _settings.model_dump()
    if key_name == "GEMINI_API_KEY":
        data["gemini_api_key"] = cleaned
    elif key_name == "TAVILY_API_KEY":
        data["tavily_api_key"] = cleaned
    elif key_name == "SERPER_API_KEY":
        data["serper_api_key"] = cleaned
    _settings = Settings(**data)

    if persist_to_env:
        ENV_FILE.parent.mkdir(parents=True, exist_ok=True)
        if not ENV_FILE.exists():
            ENV_FILE.write_text("", encoding="utf-8")
        set_key(str(ENV_FILE), key_name, cleaned, quote_mode="never")
