"""Comprehensive backend test suite for STELLA."""

from __future__ import annotations

import io
import os
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

import docx
import openpyxl
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pptx import Presentation

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
sys.path.insert(0, str(BACKEND_DIR))

# Isolate test DB and uploads before importing app
_tmp = tempfile.TemporaryDirectory()
os.environ["STELLA_DB_PATH"] = str(Path(_tmp.name) / "test_stella.db")
os.environ["STELLA_UPLOAD_DIR"] = str(Path(_tmp.name) / "uploads")
os.environ["GEMINI_API_KEY"] = ""
os.environ["STELLA_RATE_LIMIT_PER_MINUTE"] = "300"

from app.core.security import is_sensitive_memory_content, validate_public_url
from app.main import app
from app.nlp.analyzer import analyze_message
from app.services.scheduler import scheduler
from app.tools.definitions import safe_calculate


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_health_endpoint(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.json()
    assert data["app"] == "STELLA"
    assert data["gemini"]["configured"] is False
    assert "available_models" in data


def test_chat_without_api_key_returns_honest_error(client: TestClient):
    """Never fake AI intelligence when GEMINI_API_KEY is missing."""
    res = client.post("/api/chat/stream", json={"message": "Hello Stella!"})
    assert res.status_code == 200
    body = res.text
    assert "event: meta" in body
    assert "event: error" in body
    assert "GEMINI_API_KEY" in body


def test_conversations_crud_and_export(client: TestClient):
    created = client.post("/api/conversations", json={"title": "Test Thread"}).json()
    cid = created["id"]
    assert created["title"] == "Test Thread"

    # Rename & pin
    patched = client.patch(f"/api/conversations/{cid}", json={"title": "Renamed", "pinned": True}).json()
    assert patched["title"] == "Renamed"
    assert patched["pinned"] is True

    # Search
    listed = client.get("/api/conversations?search=Renamed").json()["conversations"]
    assert any(c["id"] == cid for c in listed)

    # Export markdown
    exp = client.get(f"/api/conversations/{cid}/export?format=markdown").json()
    assert "# Renamed" in exp["content"]

    # Delete
    assert client.delete(f"/api/conversations/{cid}").json()["deleted"] is True
    assert client.get(f"/api/conversations/{cid}").status_code == 404


def test_memory_crud_privacy_and_toggle(client: TestClient):
    # Block sensitive secret
    blocked = client.post("/api/memories", json={"content": "My password is supersecret123", "category": "personal"})
    assert blocked.status_code == 400

    # Save valid memory
    res = client.post("/api/memories", json={"content": "I prefer Python with type hints", "category": "preference", "importance": 4})
    assert res.status_code == 200
    mid = res.json()["memory"]["id"]

    # Retrieve relevant
    found = client.get("/api/memories/search?q=python hints").json()["memories"]
    assert any(m["id"] == mid for m in found)

    # Update
    upd = client.patch(f"/api/memories/{mid}", json={"content": "I prefer Python 3.12 with strict type hints"}).json()
    assert "3.12" in upd["content"]

    # Disable & re-enable memory preference
    p1 = client.patch("/api/settings/preferences", json={"memory_enabled": False}).json()["preferences"]
    assert p1["memory_enabled"] is False
    p2 = client.patch("/api/settings/preferences", json={"memory_enabled": True}).json()["preferences"]
    assert p2["memory_enabled"] is True

    # Delete
    assert client.delete(f"/api/memories/{mid}").json()["deleted"] is True


def test_tasks_and_reminders_scheduler(client: TestClient):
    # Tasks CRUD
    task = client.post("/api/tasks", json={"title": "Review FastAPI tests", "priority": "high", "category": "Dev"}).json()
    tid = task["id"]
    assert task["status"] == "todo"
    done = client.patch(f"/api/tasks/{tid}", json={"status": "done"}).json()
    assert done["status"] == "done" and done["completed_at"] is not None
    assert client.delete(f"/api/tasks/{tid}").json()["deleted"] is True

    # One-time due reminder triggers cleanly
    past_iso = (datetime.now(timezone.utc) - timedelta(minutes=2)).isoformat()
    rem = client.post("/api/reminders", json={"title": "Past due test", "remind_at": past_iso, "timezone": "UTC", "recurrence": "none"}).json()
    fired = scheduler.check_due_reminders()
    assert any(r["id"] == rem["id"] for r in fired)
    after = client.get("/api/reminders").json()["reminders"]
    item = next(r for r in after if r["id"] == rem["id"])
    assert item["triggered_at"] is not None
    assert item["active"] is False

    # Acknowledge & delete
    ack = client.patch(f"/api/reminders/{rem['id']}", json={"acknowledged": True}).json()
    assert ack["acknowledged"] is True
    assert client.delete(f"/api/reminders/{rem['id']}").json()["deleted"] is True

    # Recurring reminder advances into future
    rec = client.post("/api/reminders", json={"title": "Daily standup", "remind_at": past_iso, "timezone": "UTC", "recurrence": "daily"}).json()
    scheduler.check_due_reminders()
    rec_after = next(r for r in client.get("/api/reminders").json()["reminders"] if r["id"] == rec["id"])
    assert rec_after["active"] is True
    next_dt = datetime.fromisoformat(rec_after["remind_at"])
    assert next_dt > datetime.now(timezone.utc)
    client.delete(f"/api/reminders/{rec['id']}")


def test_file_uploads_and_rejection(client: TestClient):
    # Invalid executable rejected
    bad = client.post("/api/files/upload", files={"file": ("malware.exe", b"MZ1234", "application/octet-stream")})
    assert bad.status_code == 400

    # TXT
    txt_res = client.post("/api/files/upload", files={"file": ("notes.txt", b"Hello Stella document", "text/plain")})
    assert txt_res.status_code == 200
    txt_id = txt_res.json()["id"]
    info = client.get(f"/api/files/{txt_id}").json()
    assert "Hello Stella document" in info["text_preview"]
    client.delete(f"/api/files/{txt_id}")

    # CSV
    csv_res = client.post("/api/files/upload", files={"file": ("data.csv", b"name,score\nAlice,95\nBob,88", "text/csv")})
    assert csv_res.status_code == 200
    assert "Alice | 95" in client.get(f"/api/files/{csv_res.json()['id']}").json()["text_preview"]
    client.delete(f"/api/files/{csv_res.json()['id']}")

    # DOCX
    d = docx.Document()
    d.add_paragraph("Project Stella DOCX verification")
    buf = io.BytesIO()
    d.save(buf)
    docx_res = client.post("/api/files/upload", files={"file": ("spec.docx", buf.getvalue(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")})
    assert docx_res.status_code == 200
    assert "DOCX verification" in client.get(f"/api/files/{docx_res.json()['id']}").json()["text_preview"]
    client.delete(f"/api/files/{docx_res.json()['id']}")

    # XLSX
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Metrics"
    ws.append(["Quarter", "Revenue"])
    ws.append(["Q1", 12500])
    xbuf = io.BytesIO()
    wb.save(xbuf)
    xlsx_res = client.post("/api/files/upload", files={"file": ("sheet.xlsx", xbuf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
    assert xlsx_res.status_code == 200
    assert "12500" in client.get(f"/api/files/{xlsx_res.json()['id']}").json()["text_preview"]
    client.delete(f"/api/files/{xlsx_res.json()['id']}")

    # PPTX
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[1])
    slide.shapes.title.text = "Stella Deck Title"
    pbuf = io.BytesIO()
    prs.save(pbuf)
    pptx_res = client.post("/api/files/upload", files={"file": ("deck.pptx", pbuf.getvalue(), "application/vnd.openxmlformats-officedocument.presentationml.presentation")})
    assert pptx_res.status_code == 200
    assert "Stella Deck Title" in client.get(f"/api/files/{pptx_res.json()['id']}").json()["text_preview"]
    client.delete(f"/api/files/{pptx_res.json()['id']}")

    # PNG Image
    img = Image.new("RGB", (64, 64), color=(139, 92, 246))
    ibuf = io.BytesIO()
    img.save(ibuf, format="PNG")
    img_res = client.post("/api/files/upload", files={"file": ("orb.png", ibuf.getvalue(), "image/png")})
    assert img_res.status_code == 200
    assert img_res.json()["is_image"] is True
    assert client.get(f"/api/files/{img_res.json()['id']}/raw").status_code == 200
    client.delete(f"/api/files/{img_res.json()['id']}")


def test_nlp_intent_entities_and_security():
    res = analyze_message("Remind me to study Java and Python tomorrow at 7 PM with Alex")
    assert "task_creation" in res["intents"]
    assert "tomorrow" in [d.lower() for d in res["entities"]["dates"]]
    assert any("7" in t for t in res["entities"]["times"])
    assert "java" in res["entities"]["tech_terms"]
    assert "python" in res["entities"]["tech_terms"]

    ref = analyze_message("Make it shorter and use the previous file")
    assert "shorten" in ref["context_references"]
    assert "previous_file" in ref["context_references"]

    # Sensitive detection
    assert is_sensitive_memory_content("AIzaSyDummyKeyValue1234567890")[0] is True
    assert is_sensitive_memory_content("I love clean TypeScript")[0] is False

    # Safe calculator (no arbitrary eval)
    assert safe_calculate("sqrt(144) + 25 * 4")["result"] == 112
    assert "error" in safe_calculate("__import__('os').system('ls')")

    # SSRF guard blocks loopback URLs
    with pytest.raises(ValueError):
        validate_public_url("http://127.0.0.1:8000/api/health")
    with pytest.raises(ValueError):
        validate_public_url("file:///etc/passwd")
