"""Append-only audit logging service for security and operational events."""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.core.logging import get_request_id
from nbos.db.models import AuditEvent
from nbos.db.repository import TenantContext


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
    event = AuditEvent(
        organization_id=organization_id,
        actor_user_id=actor_user_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        outcome=outcome,
        request_id=get_request_id(),
        ip_address=ip_address,
        metadata_json=metadata or {},
    )
    session.add(event)
    await session.flush()
    return event


async def list_audit_events(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    action: str | None = None,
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

    total = int((await session.execute(count_stmt)).scalar_one())
    rows = (
        await session.execute(
            base.order_by(AuditEvent.created_at.desc()).limit(limit).offset(offset)
        )
    ).scalars().all()
    return list(rows), total
