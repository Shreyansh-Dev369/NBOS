"""Permission-aware and tenant-isolated notification service."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.core.errors import NotFoundError
from nbos.db.models import Notification
from nbos.db.repository import TenantContext


async def create_notification(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
    recipient_user_id: uuid.UUID,
    category: str,
    title: str,
    body: str = "",
    action_url: str = "",
    required_permission: str = "",
) -> Notification:
    notification = Notification(
        organization_id=organization_id,
        recipient_user_id=recipient_user_id,
        category=category,
        title=title,
        body=body,
        action_url=action_url,
        required_permission=required_permission,
    )
    session.add(notification)
    await session.flush()
    return notification


async def list_my_notifications(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    unread_only: bool = False,
    limit: int = 50,
) -> list[Notification]:
    stmt = select(Notification).where(
        Notification.organization_id == tenant.organization_id,
        Notification.recipient_user_id == tenant.user_id,
    )
    if unread_only:
        stmt = stmt.where(Notification.read_at.is_(None))
    rows = (
        await session.execute(
            stmt.order_by(Notification.created_at.desc()).limit(limit)
        )
    ).scalars().all()

    return [
        n
        for n in rows
        if not n.required_permission or n.required_permission in tenant.permissions
    ]


async def mark_notification_read(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    notification_id: uuid.UUID,
) -> Notification:
    stmt = select(Notification).where(
        Notification.id == notification_id,
        Notification.organization_id == tenant.organization_id,
        Notification.recipient_user_id == tenant.user_id,
    )
    notification = (await session.execute(stmt)).scalar_one_or_none()
    if notification is None:
        raise NotFoundError("Notification was not found.")
    if notification.read_at is None:
        notification.read_at = datetime.now(UTC)
        await session.flush()
    return notification


async def mark_all_notifications_read(
    session: AsyncSession,
    *,
    tenant: TenantContext,
) -> int:
    now = datetime.now(UTC)
    rows = (
        await session.execute(
            select(Notification).where(
                Notification.organization_id == tenant.organization_id,
                Notification.recipient_user_id == tenant.user_id,
                Notification.read_at.is_(None),
            )
        )
    ).scalars().all()
    updated = 0
    for row in rows:
        if not row.required_permission or row.required_permission in tenant.permissions:
            row.read_at = now
            updated += 1
    if updated > 0:
        await session.flush()
    return updated
