import re
import uuid
from pathlib import Path
from typing import Tuple

from fastapi import HTTPException, UploadFile, status
from supabase import Client

from app.core.config import settings

ALLOWED_DOC_EXTENSIONS = {".pdf", ".txt", ".md", ".vtt", ".srt"}
ALLOWED_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}


def _sanitize_filename(name: str) -> str:
    base = Path(name or "file").name
    base = re.sub(r"[^a-zA-Z0-9._-]", "_", base)
    return base[:120] or "file"


def read_and_validate_upload(
    upload: UploadFile,
    allowed_extensions: set[str],
    max_bytes: int | None = None,
) -> Tuple[bytes, str, str, str]:
    """
    Validate file extension, non-empty content, and max size.
    Returns (file_bytes, safe_original_name, stored_filename, ext_without_dot).
    """
    original = upload.filename or "upload"
    ext = Path(original).suffix.lower()
    if ext not in allowed_extensions:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext or 'unknown'}'. Allowed: {', '.join(sorted(allowed_extensions))}",
        )

    limit = max_bytes or settings.max_upload_bytes
    content = upload.file.read(limit + 1)
    if not content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty")
    if len(content) > limit:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB} MB",
        )

    safe_orig = _sanitize_filename(original)
    stored_name = f"{uuid.uuid4().hex}_{safe_orig}"
    return content, original, stored_name, ext.lstrip(".")


def upload_to_supabase_storage(
    sb: Client,
    bucket: str,
    storage_path: str,
    data: bytes,
    content_type: str = "application/octet-stream",
    upsert: bool = False,
) -> str:
    try:
        sb.storage.from_(bucket).upload(
            path=storage_path,
            file=data,
            file_options={"content-type": content_type, "upsert": "true" if upsert else "false"},
        )
        return storage_path
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Supabase Storage upload failed: {exc}",
        )


def download_from_supabase_storage(sb: Client, bucket: str, storage_path: str) -> bytes:
    try:
        return sb.storage.from_(bucket).download(storage_path)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Could not download file from Supabase Storage: {exc}",
        )


def delete_from_supabase_storage(sb: Client, bucket: str, storage_path: str) -> None:
    try:
        sb.storage.from_(bucket).remove([storage_path])
    except Exception:
        pass


def get_public_storage_url(sb: Client, bucket: str, storage_path: str) -> str:
    return sb.storage.from_(bucket).get_public_url(storage_path)
