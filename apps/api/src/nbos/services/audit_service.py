"""Append-only audit logging service for security and operational events."""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.ai.security import redact_secrets
from nbos.core.logging import get_request_id
from nbos.db.models import AuditEvent
from nbos.db.repository import TenantContext

_SENSITIVE_META_KEYS: frozenset[str] = frozenset(
    {
        "password",
        "current_password",
        "new_password",
        "secret",
        "api_key",
        "access_token",
        "refresh_token",
        "token",
        "authorization",
        "auth_secret",
        "cookie",
        "salary",
        "base_salary",
        "gross_pay",
        "net_pay",
        "total_gross",
        "total_net",
        "total_deductions",
        "compensation",
        "bank_account",
        "routing_number",
        "iban",
        "ssn",
        "national_id",
        "tax_id",
        "pan_number",
        "personal_email",
        "personal_phone",
        "date_of_birth",
        "home_address",
        "emergency_contact",
    }
)


def _sanitize_audit_value(val: Any) -> Any:
    if isinstance(val, str):
        return redact_secrets(val)
    if isinstance(val, list):
        return [_sanitize_audit_value(v) for v in val[:50]]
    if isinstance(val, dict):
        cleaned: dict[str, Any] = {}
        for k, v in val.items():
            key_str = str(k)
            low = key_str.lower()
            if any(s in low for s in _SENSITIVE_META_KEYS):
                cleaned[key_str] = "[REDACTED]"
            else:
                cleaned[key_str] = _sanitize_audit_value(v)
        return cleaned
    return val


async def record_audit_event(
    session: AsyncSession,
    *,
    action: str,
    entity_type: str,
    entity_id: str = "",
    organization_id: uuid.UUID | None = None,
    actor_user_id: uuid.UUID | None = None,
    outcome: str = "success",
    ip_address: str = "",
    metadata: dict[str, Any] | None = None,
) -> AuditEvent:
    """Append an immutable audit log entry within the caller's transaction."""
    safe_meta = _sanitize_audit_value(metadata or {})
    event = AuditEvent(
        organization_id=organization_id,
        actor_user_id=actor_user_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        outcome=outcome,
        request_id=get_request_id(),
        ip_address=ip_address,
        metadata_json=safe_meta if isinstance(safe_meta, dict) else {},
    )
    session.add(event)
    await session.flush()
    return event


async def list_audit_events(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    action: str | None = None,
    outcome: str | None = None,
    entity_type: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[AuditEvent], int]:
    """List audit events strictly scoped to `tenant.organization_id`."""
    base = select(AuditEvent).where(AuditEvent.organization_id == tenant.organization_id)
    count_stmt = select(func.count(AuditEvent.id)).where(
        AuditEvent.organization_id == tenant.organization_id
    )
    if action:
        base = base.where(AuditEvent.action == action)
        count_stmt = count_stmt.where(AuditEvent.action == action)
    if outcome:
        base = base.where(AuditEvent.outcome == outcome)
        count_stmt = count_stmt.where(AuditEvent.outcome == outcome)
    if entity_type:
        base = base.where(AuditEvent.entity_type == entity_type)
        count_stmt = count_stmt.where(AuditEvent.entity_type == entity_type)

    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(
            base.order_by(AuditEvent.created_at.desc()).limit(limit).offset(offset)
        )
    ).scalars().all()
    return list(rows), total
