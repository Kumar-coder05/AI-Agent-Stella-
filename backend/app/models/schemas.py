"""Pydantic schemas for STELLA API."""

from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

MemoryCategory = Literal[
    "preference",
    "communication",
    "project",
    "goal",
    "instruction",
    "context",
    "personal",
]

TaskPriority = Literal["low", "medium", "high", "urgent"]
TaskStatus = Literal["todo", "in_progress", "done"]
ReminderRecurrence = Literal["none", "daily", "weekly", "monthly"]


# --- Conversations & Messages ---
class ConversationCreate(BaseModel):
    title: Optional[str] = Field(default=None, max_length=200)


class ConversationUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    pinned: Optional[bool] = None


class MessageOut(BaseModel):
    id: str
    conversation_id: str
    role: Literal["user", "assistant", "system"]
    content: str
    attachments: list[dict[str, Any]] = Field(default_factory=list)
    sources: list[dict[str, Any]] = Field(default_factory=list)
    tool_events: list[dict[str, Any]] = Field(default_factory=list)
    nlp_meta: Optional[dict[str, Any]] = None
    memory_suggestions: list[dict[str, Any]] = Field(default_factory=list)
    error: Optional[str] = None
    created_at: str


class ConversationOut(BaseModel):
    id: str
    title: str
    pinned: bool
    message_count: int = 0
    created_at: str
    updated_at: str


class ConversationDetailOut(ConversationOut):
    messages: list[MessageOut] = Field(default_factory=list)


# --- Chat ---
class ChatRequest(BaseModel):
    conversation_id: Optional[str] = None
    message: str = Field(min_length=1, max_length=32000)
    file_ids: list[str] = Field(default_factory=list, max_length=10)
    use_web_search: bool = False
    use_memory: bool = True
    voice_mode: bool = False
    language: Optional[str] = Field(default=None, max_length=32)
    timezone: Optional[str] = Field(default=None, max_length=64)
    model: Optional[str] = Field(default=None, max_length=80)
    temperature: Optional[float] = Field(default=None, ge=0.0, le=2.0)


# --- Memory ---
class MemoryCreate(BaseModel):
    content: str = Field(min_length=2, max_length=1000)
    category: MemoryCategory = "preference"
    importance: int = Field(default=3, ge=1, le=5)
    approved: bool = True
    source_conversation_id: Optional[str] = None


class MemoryUpdate(BaseModel):
    content: Optional[str] = Field(default=None, min_length=2, max_length=1000)
    category: Optional[MemoryCategory] = None
    importance: Optional[int] = Field(default=None, ge=1, le=5)
    approved: Optional[bool] = None


class MemoryOut(BaseModel):
    id: str
    content: str
    category: MemoryCategory
    importance: int
    approved: bool
    source_conversation_id: Optional[str] = None
    created_at: str
    updated_at: str


# --- Tasks ---
class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    description: Optional[str] = Field(default="", max_length=4000)
    priority: TaskPriority = "medium"
    status: TaskStatus = "todo"
    category: Optional[str] = Field(default="General", max_length=60)
    due_at: Optional[str] = None


class TaskUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=300)
    description: Optional[str] = Field(default=None, max_length=4000)
    priority: Optional[TaskPriority] = None
    status: Optional[TaskStatus] = None
    category: Optional[str] = Field(default=None, max_length=60)
    due_at: Optional[str] = None


class TaskOut(BaseModel):
    id: str
    title: str
    description: str
    priority: TaskPriority
    status: TaskStatus
    category: str
    due_at: Optional[str] = None
    completed_at: Optional[str] = None
    created_at: str
    updated_at: str


# --- Reminders ---
class ReminderCreate(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    notes: Optional[str] = Field(default="", max_length=2000)
    remind_at: str = Field(min_length=8, max_length=64)
    timezone: str = Field(default="UTC", max_length=64)
    recurrence: ReminderRecurrence = "none"
    task_id: Optional[str] = None


class ReminderUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=300)
    notes: Optional[str] = Field(default=None, max_length=2000)
    remind_at: Optional[str] = None
    timezone: Optional[str] = None
    recurrence: Optional[ReminderRecurrence] = None
    active: Optional[bool] = None
    acknowledged: Optional[bool] = None


class ReminderOut(BaseModel):
    id: str
    title: str
    notes: str
    remind_at: str
    timezone: str
    recurrence: ReminderRecurrence
    active: bool
    triggered_at: Optional[str] = None
    acknowledged: bool
    task_id: Optional[str] = None
    created_at: str
    updated_at: str


# --- Uploaded Files ---
class UploadedFileOut(BaseModel):
    id: str
    original_name: str
    extension: str
    mime_type: str
    size_bytes: int
    is_image: bool
    summary_hint: str
    page_count: Optional[int] = None
    created_at: str


# --- Web Search ---
class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=500)
    max_results: int = Field(default=6, ge=1, le=12)


class FetchUrlRequest(BaseModel):
    url: str = Field(min_length=8, max_length=2000)


# --- Settings & Preferences ---
class PreferencesUpdate(BaseModel):
    user_name: Optional[str] = Field(default=None, max_length=80)
    theme: Optional[Literal["dark", "light", "system"]] = None
    gemini_model: Optional[str] = Field(default=None, max_length=80)
    temperature: Optional[float] = Field(default=None, ge=0.0, le=2.0)
    max_output_tokens: Optional[int] = Field(default=None, ge=256, le=65536)
    system_instructions: Optional[str] = Field(default=None, max_length=4000)
    memory_enabled: Optional[bool] = None
    auto_suggest_memory: Optional[bool] = None
    voice_name: Optional[str] = Field(default=None, max_length=200)
    voice_rate: Optional[float] = Field(default=None, ge=0.5, le=2.0)
    voice_language: Optional[str] = Field(default=None, max_length=32)
    auto_speak_in_voice_mode: Optional[bool] = None
    orb_renderer: Optional[Literal["auto", "3d", "css"]] = None
    timezone: Optional[str] = Field(default=None, max_length=64)
    use_search_grounding: Optional[bool] = None


class ApiKeyUpdateRequest(BaseModel):
    provider: Literal["gemini", "tavily", "serper"]
    api_key: str = Field(min_length=0, max_length=500)
    persist_to_env: bool = True
