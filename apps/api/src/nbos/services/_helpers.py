"""Shared domain normalization, validation, and SQL helper utilities."""

from __future__ import annotations

import re
from decimal import ROUND_HALF_UP, Decimal

from nbos.core.errors import ValidationError

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_PHONE_RE = re.compile(r"^[+0-9()\-\s.]{5,32}$")


def money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def qty(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)


def escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def normalize_optional_email(email: str | None) -> str:
    cleaned = (email or "").strip().lower()
    if cleaned and not _EMAIL_RE.match(cleaned):
        raise ValidationError("Provide a valid email address.")
    return cleaned


def normalize_optional_phone(phone: str | None) -> str:
    cleaned = (phone or "").strip()
    if cleaned and not _PHONE_RE.match(cleaned):
        raise ValidationError(
            "Phone number must be 5–32 characters using digits, spaces, '+', '-', or parentheses."
        )
    return cleaned
