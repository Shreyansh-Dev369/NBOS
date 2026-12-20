"""Secure tenant-isolated local document storage for HRMS, Procurement, and Helpdesk files."""

from __future__ import annotations

import hashlib
import os
import re
import uuid
from dataclasses import dataclass
from pathlib import Path

from nbos.core.config import Settings
from nbos.core.errors import NotFoundError, ValidationError

ALLOWED_DOC_EXTENSIONS: frozenset[str] = frozenset(
    {".pdf", ".txt", ".md", ".csv", ".png", ".jpg", ".jpeg", ".webp", ".doc", ".docx", ".xlsx"}
)
ALLOWED_DOC_MIME_PREFIXES: tuple[str, ...] = (
    "application/pdf",
    "text/plain",
    "text/markdown",
    "text/csv",
    "image/png",
    "image/jpeg",
    "image/webp",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.",
    "application/octet-stream",
)
_SAFE_NAME_RE = re.compile(r"[^A-Za-z0-9._\- ]+")


@dataclass(frozen=True)
class StoredDocument:
    storage_key: str
    safe_filename: str
    mime_type: str
    size_bytes: int
    sha256_hex: str


def _resolve_root(settings: Settings) -> Path:
    root = Path(settings.upload_storage_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def sanitize_filename(raw_name: str) -> str:
    base = os.path.basename((raw_name or "document.bin").replace("\\", "/")).strip()
    cleaned = _SAFE_NAME_RE.sub("_", base).strip(". ")
    if not cleaned:
        cleaned = "document.txt"
    return cleaned[:180]


def save_tenant_file(
    *,
    settings: Settings,
    organization_id: uuid.UUID,
    namespace: str,
    original_filename: str,
    content_type: str | None,
    payload: bytes,
) -> StoredDocument:
    """Validate and persist an uploaded file inside a tenant-scoped directory."""
    if not payload:
        raise ValidationError("Uploaded file is empty.")
    if len(payload) > settings.max_document_upload_bytes:
        limit_mb = settings.max_document_upload_bytes // (1024 * 1024)
        raise ValidationError(f"Uploaded file exceeds maximum allowed size ({limit_mb} MB).")

    safe_name = sanitize_filename(original_filename)
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_DOC_EXTENSIONS:
        raise ValidationError(
            f"Unsupported file extension '{ext or 'none'}'. Allowed: "
            + ", ".join(sorted(ALLOWED_DOC_EXTENSIONS))
        )

    mime = (content_type or "application/octet-stream").split(";")[0].strip().lower()
    if not any(mime.startswith(p) for p in ALLOWED_DOC_MIME_PREFIXES):
        raise ValidationError(f"Unsupported MIME type '{mime}'.")

    safe_ns = re.sub(r"[^a-z0-9_]", "", namespace.lower()) or "files"
    file_id = uuid.uuid4().hex
    storage_key = f"{organization_id}/{safe_ns}/{file_id}{ext}"

    root = _resolve_root(settings)
    target = (root / storage_key).resolve()
    try:
        target.relative_to(root)
    except ValueError as exc:
        raise ValidationError("Invalid document storage path.") from exc

    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(payload)
    return StoredDocument(
        storage_key=storage_key,
        safe_filename=safe_name,
        mime_type=mime,
        size_bytes=len(payload),
        sha256_hex=hashlib.sha256(payload).hexdigest(),
    )


def read_tenant_file(
    *,
    settings: Settings,
    organization_id: uuid.UUID,
    storage_key: str,
) -> bytes:
    """Load bytes only when the storage key belongs strictly to `organization_id`."""
    expected_prefix = f"{organization_id}/"
    if not storage_key or not storage_key.startswith(expected_prefix):
        raise NotFoundError("Document file was not found.")
    root = _resolve_root(settings)
    target = (root / storage_key).resolve()
    try:
        target.relative_to(root)
    except ValueError as exc:
        raise NotFoundError("Document file was not found.") from exc
    if not target.is_file():
        raise NotFoundError("Document file was not found.")
    return target.read_bytes()


def delete_tenant_file(
    *,
    settings: Settings,
    organization_id: uuid.UUID,
    storage_key: str,
) -> None:
    expected_prefix = f"{organization_id}/"
    if not storage_key or not storage_key.startswith(expected_prefix):
        return
    root = _resolve_root(settings)
    target = (root / storage_key).resolve()
    try:
        target.relative_to(root)
    except ValueError:
        return
    if target.is_file():
        target.unlink()
