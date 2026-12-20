"""Cryptographic helpers for passwords, JWT access tokens, and opaque refresh tokens."""

from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

from nbos.core.config import Settings, get_settings
from nbos.core.errors import AuthenticationError, ValidationError

_prod_hasher = PasswordHasher(
    time_cost=3,
    memory_cost=65536,
    parallelism=4,
)
_test_hasher = PasswordHasher(
    time_cost=2,
    memory_cost=16384,
    parallelism=2,
)


def _active_hasher() -> PasswordHasher:
    return _test_hasher if get_settings().environment == "test" else _prod_hasher


def validate_password_strength(password: str) -> None:
    """Enforce baseline password complexity rules."""
    if len(password) < 10:
        raise ValidationError("Password must be at least 10 characters long.")
    if len(password) > 128:
        raise ValidationError("Password must not exceed 128 characters.")
    has_letter = any(ch.isalpha() for ch in password)
    has_digit = any(ch.isdigit() for ch in password)
    if not (has_letter and has_digit):
        raise ValidationError("Password must contain at least one letter and one number.")


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _active_hasher().hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored Argon2 hash."""
    try:
        return bool(_active_hasher().verify(password_hash, password))
    except (VerifyMismatchError, InvalidHashError):
        return False


def password_needs_rehash(password_hash: str) -> bool:
    """Return True if stored Argon2 hash parameters should be upgraded."""
    try:
        return bool(_active_hasher().check_needs_rehash(password_hash))
    except InvalidHashError:
        return False


def generate_opaque_token() -> str:
    """Generate a high-entropy URL-safe opaque token for sessions or invitations."""
    return secrets.token_urlsafe(48)


def hash_opaque_token(token: str) -> str:
    """Hash an opaque token with SHA-256 before persistence."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_access_token(
    *,
    user_id: str,
    session_id: str,
    settings: Settings,
    active_organization_id: str | None = None,
) -> str:
    """Issue a signed short-lived JWT access token."""
    now = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": user_id,
        "sid": session_id,
        "type": "access",
        "jti": secrets.token_hex(12),
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.jwt_access_ttl_minutes)).timestamp()),
    }
    if active_organization_id:
        payload["tid"] = active_organization_id
    return str(jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm))


def decode_access_token(token: str, settings: Settings) -> dict[str, Any]:
    """Verify and decode a JWT access token."""
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "sid", "exp", "type"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise AuthenticationError("Access token has expired.") from exc
    except jwt.PyJWTError as exc:
        raise AuthenticationError("Invalid access token.") from exc

    if payload.get("type") != "access":
        raise AuthenticationError("Invalid token type.")
    return dict(payload)
