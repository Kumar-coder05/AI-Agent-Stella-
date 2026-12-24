"""File upload, listing, preview, and deletion endpoints."""

from __future__ import annotations

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse

from app.database import repositories as repo
from app.services.documents import get_file_disk_path, remove_file, save_and_process_upload

router = APIRouter(prefix="/api/files", tags=["files"])


def _public_file(rec: dict) -> dict:
    return {
        "id": rec["id"],
        "original_name": rec["original_name"],
        "extension": rec["extension"],
        "mime_type": rec["mime_type"],
        "size_bytes": rec["size_bytes"],
        "is_image": rec["is_image"],
        "summary_hint": rec["summary_hint"],
        "page_count": rec["page_count"],
        "metadata": rec.get("metadata", {}),
        "created_at": rec["created_at"],
    }


@router.post("/upload")
async def upload_file(file: UploadFile = File(...)):
    data = await file.read()
    rec = save_and_process_upload(file.filename or "file", file.content_type, data)
    return _public_file(rec)


@router.get("")
async def list_files():
    return {"files": [_public_file(f) for f in repo.list_uploaded_files()]}


@router.get("/{file_id}")
async def get_file_info(file_id: str):
    rec = repo.get_uploaded_file(file_id)
    if not rec:
        raise HTTPException(status_code=404, detail="File not found.")
    out = _public_file(rec)
    out["text_preview"] = (rec.get("extracted_text") or "")[:1200]
    return out


@router.get("/{file_id}/raw")
async def get_file_raw(file_id: str):
    rec = repo.get_uploaded_file(file_id)
    if not rec:
        raise HTTPException(status_code=404, detail="File not found.")
    path = get_file_disk_path(rec)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Stored file is missing from disk.")
    # Only render images inline; force attachment for other formats for safety
    disposition = "inline" if rec["is_image"] else "attachment"
    safe_header_name = rec["original_name"].replace('"', "'").replace("\r", "").replace("\n", "")
    return FileResponse(
        path=str(path),
        media_type=rec["mime_type"],
        filename=safe_header_name,
        headers={"Content-Disposition": f'{disposition}; filename="{safe_header_name}"', "X-Content-Type-Options": "nosniff"},
    )


@router.delete("/{file_id}")
async def delete_file(file_id: str):
    ok = remove_file(file_id)
    if not ok:
        raise HTTPException(status_code=404, detail="File not found.")
    return {"deleted": True, "id": file_id}
