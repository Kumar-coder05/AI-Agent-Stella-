"""Document & image ingestion and safe text extraction (never executes uploaded files)."""

from __future__ import annotations

import csv
import io
import mimetypes
import uuid
from pathlib import Path
from typing import Any

from fastapi import HTTPException, status

from app.core.config import get_settings
from app.core.security import IMAGE_EXTENSIONS, sanitize_filename, validate_upload_extension
from app.database import repositories as repo

MAX_EXTRACTED_CHARS = 80_000


def _extract_pdf(path: Path) -> tuple[str, int, dict[str, Any]]:
    from pypdf import PdfReader

    reader = PdfReader(str(path))
    parts: list[str] = []
    total_chars = 0
    for idx, page in enumerate(reader.pages, start=1):
        try:
            text = (page.extract_text() or "").strip()
        except Exception:
            text = ""
        if text:
            chunk = f"[Page {idx}]\n{text}"
            parts.append(chunk)
            total_chars += len(chunk)
            if total_chars >= MAX_EXTRACTED_CHARS:
                parts.append("\n[... Document truncated at extraction limit ...]")
                break
    return "\n\n".join(parts), len(reader.pages), {"format": "pdf", "pages": len(reader.pages)}


def _extract_docx(path: Path) -> tuple[str, int | None, dict[str, Any]]:
    import docx

    doc = docx.Document(str(path))
    parts: list[str] = []
    for p in doc.paragraphs:
        if p.text.strip():
            parts.append(p.text.strip())
    table_count = len(doc.tables)
    for t_idx, table in enumerate(doc.tables, start=1):
        parts.append(f"\n[Table {t_idx}]")
        for row in table.rows[:80]:
            parts.append(" | ".join(cell.text.strip().replace("\n", " ") for cell in row.cells))
    text = "\n".join(parts)[:MAX_EXTRACTED_CHARS]
    return text, None, {"format": "docx", "paragraphs": len(doc.paragraphs), "tables": table_count}


def _extract_pptx(path: Path) -> tuple[str, int, dict[str, Any]]:
    from pptx import Presentation

    prs = Presentation(str(path))
    parts: list[str] = []
    for idx, slide in enumerate(prs.slides, start=1):
        slide_texts: list[str] = []
        for shape in slide.shapes:
            if shape.has_text_frame:
                t = shape.text_frame.text.strip()
                if t:
                    slide_texts.append(t)
        if slide_texts:
            parts.append(f"[Slide {idx}]\n" + "\n".join(slide_texts))
    text = "\n\n".join(parts)[:MAX_EXTRACTED_CHARS]
    return text, len(prs.slides), {"format": "pptx", "slides": len(prs.slides)}


def _extract_xlsx(path: Path) -> tuple[str, int, dict[str, Any]]:
    import openpyxl

    wb = openpyxl.load_workbook(str(path), read_only=True, data_only=True)
    parts: list[str] = []
    sheet_names = list(wb.sheetnames)
    try:
        for name in sheet_names[:10]:
            ws = wb[name]
            parts.append(f"[Sheet: {name}]")
            row_count = 0
            for row in ws.iter_rows(values_only=True):
                if all(v is None for v in row):
                    continue
                vals = ["" if v is None else str(v) for v in row[:30]]
                parts.append(" | ".join(vals))
                row_count += 1
                if row_count >= 150:
                    parts.append("[... Sheet truncated at 150 rows ...]")
                    break
            parts.append("")
    finally:
        wb.close()
    text = "\n".join(parts)[:MAX_EXTRACTED_CHARS]
    return text, len(sheet_names), {"format": "xlsx", "sheets": sheet_names}


def _extract_csv(raw_bytes: bytes) -> tuple[str, int | None, dict[str, Any]]:
    decoded = raw_bytes.decode("utf-8", errors="replace")
    reader = csv.reader(io.StringIO(decoded))
    rows: list[str] = []
    total_rows = 0
    for r in reader:
        total_rows += 1
        if total_rows <= 250:
            rows.append(" | ".join(cell.strip() for cell in r[:40]))
    if total_rows > 250:
        rows.append(f"[... CSV truncated: showing 250 of {total_rows} rows ...]")
    text = "\n".join(rows)[:MAX_EXTRACTED_CHARS]
    return text, None, {"format": "csv", "rows": total_rows}


def _extract_image_info(path: Path) -> tuple[str, int | None, dict[str, Any]]:
    try:
        from PIL import Image

        with Image.open(path) as img:
            width, height = img.size
            fmt = img.format or path.suffix.lstrip(".").upper()
            mode = img.mode
            return "", None, {"format": fmt, "width": width, "height": height, "mode": mode}
    except Exception:
        return "", None, {"format": path.suffix.lstrip(".").upper()}


def save_and_process_upload(original_name: str, content_type: str | None, data: bytes) -> dict[str, Any]:
    """Validate, persist to disk, extract text/metadata safely, and record in SQLite."""
    settings = get_settings()
    max_bytes = settings.max_upload_mb * 1024 * 1024

    if not data:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if len(data) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds the {settings.max_upload_mb} MB upload limit.",
        )

    safe_name = sanitize_filename(original_name)
    ext = validate_upload_extension(safe_name)
    is_image = ext in IMAGE_EXTENSIONS

    file_id = uuid.uuid4().hex
    stored_name = f"{file_id}{ext}"
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    dest = settings.upload_dir / stored_name
    dest.write_bytes(data)

    guessed_mime = content_type or mimetypes.guess_type(safe_name)[0] or "application/octet-stream"
    if is_image and not guessed_mime.startswith("image/"):
        guessed_mime = mimetypes.guess_type(safe_name)[0] or "image/png"

    extracted_text = ""
    page_count: int | None = None
    metadata: dict[str, Any] = {}
    summary_hint = ""

    try:
        if is_image:
            extracted_text, page_count, metadata = _extract_image_info(dest)
            dims = f"{metadata.get('width')}×{metadata.get('height')}" if metadata.get("width") else "image"
            summary_hint = f"Image ({metadata.get('format', ext.lstrip('.').upper())}, {dims})"
        elif ext == ".pdf":
            extracted_text, page_count, metadata = _extract_pdf(dest)
            summary_hint = f"PDF document ({page_count} page{'s' if page_count != 1 else ''})"
        elif ext == ".docx":
            extracted_text, page_count, metadata = _extract_docx(dest)
            summary_hint = f"Word document ({metadata.get('paragraphs', 0)} paragraphs, {metadata.get('tables', 0)} tables)"
        elif ext == ".pptx":
            extracted_text, page_count, metadata = _extract_pptx(dest)
            summary_hint = f"Presentation ({page_count} slide{'s' if page_count != 1 else ''})"
        elif ext in {".xlsx", ".xls"}:
            if ext == ".xls":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Legacy .xls files are not supported by openpyxl. Please convert to .xlsx or .csv.",
                )
            extracted_text, page_count, metadata = _extract_xlsx(dest)
            summary_hint = f"Excel workbook ({page_count} sheet{'s' if page_count != 1 else ''})"
        elif ext == ".csv":
            extracted_text, page_count, metadata = _extract_csv(data)
            summary_hint = f"CSV spreadsheet ({metadata.get('rows', 0)} rows)"
        else:
            extracted_text = data.decode("utf-8", errors="replace")[:MAX_EXTRACTED_CHARS]
            line_count = extracted_text.count("\n") + 1 if extracted_text else 0
            metadata = {"format": ext.lstrip("."), "lines": line_count}
            summary_hint = f"Text/code file ({line_count} lines)"
    except HTTPException:
        dest.unlink(missing_ok=True)
        raise
    except Exception as exc:
        dest.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Failed to parse '{safe_name}': {exc}",
        ) from exc

    return repo.create_uploaded_file(
        file_id=file_id,
        original_name=safe_name,
        stored_name=stored_name,
        extension=ext,
        mime_type=guessed_mime,
        size_bytes=len(data),
        is_image=is_image,
        extracted_text=extracted_text,
        summary_hint=summary_hint,
        page_count=page_count,
        metadata=metadata,
    )


def get_file_disk_path(record: dict[str, Any]) -> Path:
    return get_settings().upload_dir / record["stored_name"]


def remove_file(file_id: str) -> bool:
    record = repo.delete_uploaded_file(file_id)
    if not record:
        return False
    get_file_disk_path(record).unlink(missing_ok=True)
    return True
