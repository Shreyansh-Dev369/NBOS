"""Shared AI security utilities: SSRF URL checks, HTML sanitization, secret encryption."""

from __future__ import annotations

import base64
import hashlib
import html
import ipaddress
import re
import socket
from html.parser import HTMLParser
from typing import Any
from urllib.parse import urlparse

from cryptography.fernet import Fernet, InvalidToken

from nbos.core.errors import ValidationError

_BLOCKED_METADATA_CIDR = ipaddress.ip_network("169.254.0.0/16")
_SECRET_LEAK_RE = re.compile(
    r"(?i)(Bearer\s+[A-Za-z0-9._\-]{12,}|sk-[A-Za-z0-9_\-]{12,}|AIza[0-9A-Za-z_\-]{20,})"
)


def _derive_fernet(secret_material: str) -> Fernet:
    digest = hashlib.sha256(secret_material.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_secret(plaintext: str, secret_material: str) -> str:
    """Encrypt an integration credential at rest using authenticated symmetric encryption."""
    clean = plaintext.strip()
    if not clean:
        return ""
    return _derive_fernet(secret_material).encrypt(clean.encode("utf-8")).decode("ascii")


def decrypt_secret(ciphertext: str, secret_material: str) -> str:
    """Decrypt an integration credential encrypted with `encrypt_secret`."""
    if not ciphertext.strip():
        return ""
    try:
        return _derive_fernet(secret_material).decrypt(ciphertext.encode("ascii")).decode("utf-8")
    except InvalidToken as exc:
        raise ValidationError("Stored integration credential could not be decrypted.") from exc


def mask_secret_hint(secret: str) -> str:
    clean = secret.strip()
    if not clean:
        return ""
    if len(clean) <= 6:
        return "******"
    return f"***{clean[-4:]}"


def redact_secrets(text: str) -> str:
    """Redact common bearer/API key tokens before persisting or surfacing external text."""
    return _SECRET_LEAK_RE.sub("[REDACTED_CREDENTIAL]", text)


def sanitize_tool_output(raw_text: str, *, max_bytes: int = 32_768) -> tuple[str, bool]:
    """Enforce output size limit and secret masking on untrusted external tool responses."""
    cleaned = redact_secrets(raw_text or "")
    encoded = cleaned.encode("utf-8", errors="replace")
    if len(encoded) <= max_bytes:
        return cleaned, False
    truncated = encoded[:max_bytes].decode("utf-8", errors="ignore")
    return f"{truncated}\n...[OUTPUT TRUNCATED AT {max_bytes} BYTES]", True


def wrap_untrusted_data(kind: str, attrs: dict[str, Any], content: str) -> str:
    """Wrap external text in passive XML delimiters preventing control-char injection."""
    attr_str = " ".join(
        f'{k}="{html.escape(str(v), quote=True)}"' for k, v in attrs.items() if v is not None
    )
    safe_body = content.replace("</untrusted_data>", "&lt;/untrusted_data&gt;")
    header = f'<untrusted_data type="{html.escape(kind, quote=True)}"'
    if attr_str:
        header = f"{header} {attr_str}"
    return f"{header}>\n{safe_body}\n</untrusted_data>"


def _validate_ip_address(
    ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address,
    *,
    allow_private_loopback: bool,
) -> None:
    if isinstance(ip_obj, ipaddress.IPv6Address):
        if ip_obj.ipv4_mapped is not None:
            _validate_ip_address(
                ip_obj.ipv4_mapped, allow_private_loopback=allow_private_loopback
            )
            return
        if ip_obj == ipaddress.IPv6Address("fd00:ec2::254"):
            raise ValidationError(
                "Outbound requests to cloud instance metadata IPs are blocked."
            )
        if ip_obj in ipaddress.IPv6Network("64:ff9b::/96"):
            embedded_v4 = ipaddress.IPv4Address(int(ip_obj) & 0xFFFFFFFF)
            _validate_ip_address(
                embedded_v4, allow_private_loopback=allow_private_loopback
            )
            return

    if ip_obj.version == 4 and ip_obj in _BLOCKED_METADATA_CIDR:
        raise ValidationError("Outbound requests to link-local / cloud metadata IPs are blocked.")
    if ip_obj.is_link_local or ip_obj.is_multicast or ip_obj.is_unspecified:
        raise ValidationError("Outbound requests to link-local or multicast addresses are blocked.")
    if not allow_private_loopback and (
        ip_obj.is_loopback or ip_obj.is_private or ip_obj.is_reserved
    ):
        raise ValidationError(
            "Outbound requests to loopback or private network addresses are blocked by SSRF policy."
        )


def validate_outbound_url(raw_url: str, *, allow_private_loopback: bool = False) -> str:
    """Validate URL scheme, credentials, and resolved IPs against SSRF attacks."""
    url = raw_url.strip()
    if not url:
        raise ValidationError("URL cannot be empty.")
    if any(ord(c) < 32 for c in url):
        raise ValidationError("URL contains disallowed control characters.")

    parsed = urlparse(url)
    if parsed.scheme.lower() not in {"http", "https"}:
        raise ValidationError("Only http and https URLs are permitted.")
    if parsed.username or parsed.password:
        raise ValidationError("Embedded URL credentials are not permitted.")
    hostname = (parsed.hostname or "").strip().lower()
    if not hostname:
        raise ValidationError("URL must include a valid hostname.")

    if not allow_private_loopback and hostname in {
        "localhost",
        "localhost.localdomain",
        "metadata.google.internal",
    }:
        raise ValidationError(
            "Localhost and internal metadata hostnames are blocked by SSRF policy."
        )

    try:
        literal_ip = ipaddress.ip_address(hostname)
    except ValueError:
        literal_ip = None

    if literal_ip is not None:
        _validate_ip_address(literal_ip, allow_private_loopback=allow_private_loopback)
        return url

    target_port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        infos = socket.getaddrinfo(hostname, target_port)
    except socket.gaierror as exc:
        if allow_private_loopback and hostname in {"localhost", "127.0.0.1", "testserver"}:
            return url
        raise ValidationError(f"Hostname '{hostname}' could not be resolved safely.") from exc

    for _fam, _kind, _proto, _canon, sockaddr in infos:
        ip_str = str(sockaddr[0]).split("%", 1)[0]
        ip_obj = ipaddress.ip_address(ip_str)
        _validate_ip_address(ip_obj, allow_private_loopback=allow_private_loopback)

    return url


class _SafeTextHTMLParser(HTMLParser):
    """Strip HTML tags and ignore script/style blocks safely without code execution."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._skip_depth = 0
        self._parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        low = tag.lower()
        if low in {"script", "style", "noscript", "svg"}:
            self._skip_depth += 1
        elif low in {"p", "div", "li", "br", "h1", "h2", "h3", "h4", "tr", "section"}:
            self._parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        low = tag.lower()
        if low in {"script", "style", "noscript", "svg"} and self._skip_depth > 0:
            self._skip_depth -= 1

    def handle_data(self, data: str) -> None:
        if self._skip_depth == 0 and data:
            self._parts.append(data)

    def extracted_text(self) -> str:
        joined = " ".join(part.strip() for part in self._parts if part.strip())
        return re.sub(r"[ \t]+", " ", re.sub(r"\n{3,}", "\n\n", joined)).strip()


def extract_safe_text_from_html(raw_bytes: bytes) -> str:
    text = raw_bytes.decode("utf-8", errors="replace")
    parser = _SafeTextHTMLParser()
    parser.feed(text)
    parser.close()
    return parser.extracted_text()
