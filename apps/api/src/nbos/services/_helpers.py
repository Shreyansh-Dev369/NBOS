"""Shared domain normalization, validation, and SQL helper utilities."""

from __future__ import annotations

import re
import uuid
from datetime import UTC, date, datetime, tzinfo
from decimal import ROUND_HALF_UP, Decimal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.core.errors import ValidationError
from nbos.db.models import Membership

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_PHONE_RE = re.compile(r"^[+0-9()\-\s.]{5,32}$")


def safe_zoneinfo(tz_name: str | None) -> tzinfo:
    if not tz_name:
        return UTC
    try:
        return ZoneInfo(tz_name)
    except ZoneInfoNotFoundError:
        return UTC


def org_today(tz_name: str | None, *, now_utc: datetime | None = None) -> date:
    current = now_utc or datetime.now(UTC)
    return current.astimezone(safe_zoneinfo(tz_name)).date()


def as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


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


async def ensure_active_org_member(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
    user_id: uuid.UUID,
) -> Membership:
    """Verify that a user holds an active membership in the target organization."""
    member = (
        await session.execute(
            select(Membership).where(
                Membership.organization_id == organization_id,
                Membership.user_id == user_id,
                Membership.status == "active",
            )
        )
    ).scalar_one_or_none()
    if member is None:
        raise ValidationError("Assignee must be an active member of this organization.")
    return member
