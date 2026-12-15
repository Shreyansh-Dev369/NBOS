"""Document upload validation, safe text extraction (PDF/DOCX/MD/TXT), and chunking."""

from __future__ import annotations

import hashlib
import io
import os
import re
import xml.etree.ElementTree as ET
import zipfile
import zlib
from dataclasses import dataclass

from nbos.core.errors import ValidationError

_ALLOWED_EXTENSIONS = {".txt", ".md", ".markdown", ".pdf", ".docx"}
_ALLOWED_MIME_BY_EXT: dict[str, set[str]] = {
    ".txt": {"text/plain", "application/octet-stream", ""},
    ".md": {"text/markdown", "text/x-markdown", "text/plain", "application/octet-stream", ""},
    ".markdown": {"text/markdown", "text/x-markdown", "text/plain", "application/octet-stream", ""},
    ".pdf": {"application/pdf", "application/x-pdf", "application/octet-stream"},
    ".docx": {
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/zip",
        "application/octet-stream",
    },
}
_MAX_DOCX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024
_MAX_PDF_STREAM_BYTES = 25 * 1024 * 1024


@dataclass(frozen=True)
class ExtractedSection:
    heading: str
    page_number: int | None
    text: str


@dataclass(frozen=True)
class DocumentChunkDraft:
    chunk_index: int
    heading: str
    page_number: int | None
    token_estimate: int
    content: str


class DocumentExtractionError(Exception):
    """Raised when a validated file cannot produce extractable text safely."""


def sanitize_filename(raw_name: str) -> str:
    base = os.path.basename(raw_name or "document.txt").strip()
    cleaned = re.sub(r"[^A-Za-z0-9._\- ]+", "_", base)
    return cleaned[:200] or "document.txt"


def validate_upload_file(
    *,
    filename: str,
    mime_type: str,
    raw_bytes: bytes,
    max_bytes: int,
) -> tuple[str, str, str]:
    """Validate size, extension, MIME, and magic bytes. Returns (clean_name, ext, sha256)."""
    if not raw_bytes:
        raise ValidationError("Uploaded document is empty.")
    if len(raw_bytes) > max_bytes:
        raise ValidationError(
            f"Uploaded file exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB."
        )

    clean_name = sanitize_filename(filename)
    _, ext = os.path.splitext(clean_name.lower())
    if ext not in _ALLOWED_EXTENSIONS:
        raise ValidationError(
            f"Unsupported file extension '{ext or 'none'}'. Allowed: .pdf, .docx, .md, .txt."
        )

    norm_mime = (mime_type or "").split(";")[0].strip().lower()
    if norm_mime not in _ALLOWED_MIME_BY_EXT[ext]:
        raise ValidationError(
            f"MIME type '{norm_mime or 'unknown'}' does not match file type '{ext}'."
        )

    # Signature inspection — never trust extension or Content-Type header alone
    if ext == ".pdf":
        if b"%PDF-" not in raw_bytes[:1024]:
            raise ValidationError("Invalid PDF signature: file header does not match %PDF-.")
    elif ext == ".docx":
        if not raw_bytes.startswith(b"PK\x03\x04"):
            raise ValidationError("Invalid DOCX signature: file is not a valid ZIP OOXML package.")
        try:
            with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
                infos = zf.infolist()
                if sum(info.file_size for info in infos) > _MAX_DOCX_UNCOMPRESSED_BYTES:
                    raise ValidationError("DOCX uncompressed content exceeds safety threshold.")
                if "word/document.xml" not in zf.namelist():
                    raise ValidationError("DOCX archive is missing word/document.xml.")
        except zipfile.BadZipFile as exc:
            raise ValidationError("Corrupted or invalid DOCX archive.") from exc
    else:
        if b"\x00" in raw_bytes:
            raise ValidationError("Binary NUL bytes rejected in text/markdown document.")
        try:
            raw_bytes.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise ValidationError("Text/Markdown file must be valid UTF-8.") from exc

    sha256 = hashlib.sha256(raw_bytes).hexdigest()
    return clean_name, ext, sha256


def _extract_markdown_or_text(raw_bytes: bytes) -> list[ExtractedSection]:
    text = raw_bytes.decode("utf-8").replace("\r\n", "\n").strip()
    if not text:
        raise DocumentExtractionError("Document contains no readable text.")

    sections: list[ExtractedSection] = []
    current_heading = ""
    buf: list[str] = []

    for line in text.splitlines():
        heading_match = re.match(r"^(#{1,4})\s+(.+?)\s*$", line)
        if heading_match:
            body = "\n".join(buf).strip()
            if body:
                sections.append(
                    ExtractedSection(heading=current_heading, page_number=None, text=body)
                )
            current_heading = heading_match.group(2).strip()[:250]
            buf = []
        else:
            buf.append(line)

    tail = "\n".join(buf).strip()
    if tail:
        sections.append(
            ExtractedSection(heading=current_heading, page_number=None, text=tail)
        )
    elif current_heading and not sections:
        sections.append(
            ExtractedSection(heading=current_heading, page_number=None, text=current_heading)
        )

    if not sections:
        raise DocumentExtractionError("Document contains no readable text sections.")
    return sections


def _extract_docx(raw_bytes: bytes) -> list[ExtractedSection]:
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
        xml_bytes = zf.read("word/document.xml")

    if b"<!DOCTYPE" in xml_bytes[:4096].upper() or b"<!ENTITY" in xml_bytes[:4096].upper():
        raise DocumentExtractionError("DOCX XML contains disallowed DOCTYPE/ENTITY declarations.")

    try:
        root = ET.fromstring(xml_bytes)  # noqa: S314
    except ET.ParseError as exc:
        raise DocumentExtractionError("Unable to parse DOCX XML content cleanly.") from exc

    ns_w = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    sections: list[ExtractedSection] = []
    current_heading = ""
    buf: list[str] = []

    for para in root.iter(f"{ns_w}p"):
        style_val = ""
        ppr = para.find(f"{ns_w}pPr")
        if ppr is not None:
            pstyle = ppr.find(f"{ns_w}pStyle")
            if pstyle is not None:
                style_val = str(pstyle.attrib.get(f"{ns_w}val", ""))

        texts = [node.text for node in para.iter(f"{ns_w}t") if node.text]
        line = "".join(texts).strip()
        if not line:
            continue

        if style_val.lower().startswith("heading"):
            if buf:
                sections.append(
                    ExtractedSection(
                        heading=current_heading, page_number=None, text="\n".join(buf)
                    )
                )
                buf = []
            current_heading = line[:250]
        else:
            buf.append(line)

    if buf:
        sections.append(
            ExtractedSection(heading=current_heading, page_number=None, text="\n".join(buf))
        )
    elif current_heading and not sections:
        sections.append(
            ExtractedSection(heading=current_heading, page_number=None, text=current_heading)
        )

    if not sections:
        raise DocumentExtractionError("DOCX contains no extractable text paragraphs.")
    return sections


def _decode_pdf_literal(raw_lit: bytes) -> str:
    out = bytearray()
    i = 0
    n = len(raw_lit)
    while i < n:
        b = raw_lit[i]
        if b == 0x5C and i + 1 < n:  # backslash escape
            nxt = raw_lit[i + 1]
            esc_map = {
                ord("n"): 10,
                ord("r"): 13,
                ord("t"): 9,
                ord("b"): 8,
                ord("f"): 12,
                ord("("): ord("("),
                ord(")"): ord(")"),
                ord("\\"): ord("\\"),
            }
            if nxt in esc_map:
                out.append(esc_map[nxt])
                i += 2
                continue
            if 0x30 <= nxt <= 0x37:  # octal \ddd
                oct_digits = bytes([nxt])
                j = i + 2
                while j < min(n, i + 4) and 0x30 <= raw_lit[j] <= 0x37:
                    oct_digits += bytes([raw_lit[j]])
                    j += 1
                out.append(int(oct_digits, 8) & 0xFF)
                i = j
                continue
            out.append(nxt)
            i += 2
            continue
        out.append(b)
        i += 1

    if out.startswith(b"\xfe\xff"):
        return bytes(out[2:]).decode("utf-16-be", errors="replace")
    return bytes(out).decode("latin-1", errors="replace")


def _extract_pdf_text_operators(stream_bytes: bytes) -> str:
    tokens: list[str] = []
    try:
        decoded = stream_bytes.decode("latin-1", errors="ignore")
    except Exception:
        return ""

    for bt_match in re.finditer(rb"BT\b(.*?)\bET", stream_bytes, flags=re.DOTALL):
        block = bt_match.group(1)
        pos = 0
        length = len(block)
        while pos < length:
            ch = block[pos : pos + 1]
            if ch == b"(":
                depth = 1
                start = pos + 1
                pos += 1
                while pos < length and depth > 0:
                    cur = block[pos : pos + 1]
                    if cur == b"\\" and pos + 1 < length:
                        pos += 2
                        continue
                    if cur == b"(":
                        depth += 1
                    elif cur == b")":
                        depth -= 1
                    pos += 1
                lit = block[start : pos - 1]
                text = _decode_pdf_literal(lit)
                if text:
                    tokens.append(text)
            elif ch == b"<" and block[pos : pos + 2] != b"<<":
                end_hex = block.find(b">", pos + 1)
                if end_hex != -1:
                    hex_str = re.sub(rb"\s+", b"", block[pos + 1 : end_hex])
                    if len(hex_str) % 2 == 1:
                        hex_str += b"0"
                    try:
                        raw_hex = bytes.fromhex(hex_str.decode("ascii"))
                        if raw_hex.startswith(b"\xfe\xff"):
                            tokens.append(raw_hex[2:].decode("utf-16-be", errors="ignore"))
                        else:
                            # Skip low non-printable bytes from CID glyph indices unless ASCII text
                            printable = raw_hex.decode("latin-1", errors="ignore")
                            if any(c.isalnum() for c in printable):
                                tokens.append(printable)
                    except ValueError:
                        pass
                    pos = end_hex + 1
                    continue
                pos += 1
            else:
                pos += 1
        if tokens and not tokens[-1].endswith("\n"):
            tokens.append("\n")

    if not tokens and b"Tj" in stream_bytes and decoded:
        pass
    joined = " ".join(t.strip() for t in tokens if t.strip())
    return re.sub(r"\s+", " ", joined).strip()


def _extract_pdf(raw_bytes: bytes) -> list[ExtractedSection]:
    if b"/Encrypt" in raw_bytes[:16384] or b"/Encrypt " in raw_bytes:
        raise DocumentExtractionError("Encrypted PDFs are not supported without decryption.")

    sections: list[ExtractedSection] = []
    page_num = 1
    for match in re.finditer(
        rb"<<([^<>]*(?:<<[^<>]*>>[^<>]*)*)>>\s*stream\r?\n(.*?)\r?\n?endstream",
        raw_bytes,
        re.DOTALL,
    ):
        dict_bytes = match.group(1)
        payload = match.group(2)
        if b"/FlateDecode" in dict_bytes:
            try:
                decomp = zlib.decompressobj()
                payload = decomp.decompress(payload, _MAX_PDF_STREAM_BYTES)
            except zlib.error:
                continue
        text = _extract_pdf_text_operators(payload)
        if text:
            sections.append(
                ExtractedSection(
                    heading=f"Page {page_num}",
                    page_number=page_num,
                    text=text,
                )
            )
            page_num += 1

    if not sections:
        raise DocumentExtractionError(
            "No extractable text found in PDF streams (PDF may be scanned image-only without OCR "
            "or use unsupported stream compression)."
        )
    return sections


def extract_document_sections(*, ext: str, raw_bytes: bytes) -> list[ExtractedSection]:
    if ext in {".txt", ".md", ".markdown"}:
        return _extract_markdown_or_text(raw_bytes)
    if ext == ".docx":
        return _extract_docx(raw_bytes)
    if ext == ".pdf":
        return _extract_pdf(raw_bytes)
    raise DocumentExtractionError(f"Unsupported extension '{ext}'.")


def chunk_extracted_sections(
    sections: list[ExtractedSection],
    *,
    chunk_size: int = 1000,
    chunk_overlap: int = 180,
) -> list[DocumentChunkDraft]:
    """Split extracted sections into structure-aware overlapping chunks."""
    safe_size = max(200, chunk_size)
    safe_overlap = max(0, min(chunk_overlap, safe_size // 2))
    chunks: list[DocumentChunkDraft] = []
    idx = 0

    for sec in sections:
        text = re.sub(r"\n{3,}", "\n\n", sec.text.strip())
        if not text:
            continue
        start = 0
        n = len(text)
        while start < n:
            end = min(n, start + safe_size)
            if end < n:
                split_nl = text.rfind("\n", start + safe_size // 2, end)
                split_sp = text.rfind(" ", start + safe_size // 2, end)
                if split_nl != -1:
                    end = split_nl
                elif split_sp != -1:
                    end = split_sp
            slice_text = text[start:end].strip()
            if slice_text:
                chunks.append(
                    DocumentChunkDraft(
                        chunk_index=idx,
                        heading=sec.heading,
                        page_number=sec.page_number,
                        token_estimate=max(1, len(slice_text) // 4),
                        content=slice_text,
                    )
                )
                idx += 1
            if end >= n:
                break
            next_start = end - safe_overlap
            start = next_start if next_start > start else end
    return chunks
