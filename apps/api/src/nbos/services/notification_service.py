"""Permission-aware and tenant-isolated notification service."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.core.errors import NotFoundError
from nbos.db.models import Membership, Notification, Permission, RolePermission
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
    dedup_key: str | None = None,
) -> Notification:
    notification = Notification(
        organization_id=organization_id,
        recipient_user_id=recipient_user_id,
        category=category,
        title=title,
        body=body,
        action_url=action_url,
        required_permission=required_permission,
        dedup_key=dedup_key,
    )
    session.add(notification)
    await session.flush()
    return notification


_NOTIFICATION_CATEGORY_MODULE: dict[str, str] = {
    "crm": "crm",
    "erp": "erp_core",
    "finance": "finance",
    "project": "projects",
    "task": "tasks",
    "ai": "ai_assistant",
    "ai_draft": "ai_assistant",
    "ai_action": "ai_assistant",
    "workflow": "ai_assistant",
    "hrms": "hrms",
    "hr": "hrms",
    "payroll": "payroll",
    "inventory": "inventory",
    "warehouse": "warehouse",
    "procurement": "procurement",
    "supply_chain": "supply_chain",
    "marketing": "marketing",
    "helpdesk": "helpdesk",
    "bi": "bi",
}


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
            stmt.order_by(Notification.created_at.desc()).limit(limit * 3)
        )
    ).scalars().all()

    visible: list[Notification] = []
    for n in rows:
        if n.required_permission and n.required_permission not in tenant.permissions:
            continue
        req_mod = _NOTIFICATION_CATEGORY_MODULE.get(n.category)
        if req_mod and req_mod not in tenant.enabled_modules:
            continue
        visible.append(n)
        if len(visible) >= limit:
            break
    return visible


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
        if row.required_permission and row.required_permission not in tenant.permissions:
            continue
        req_mod = _NOTIFICATION_CATEGORY_MODULE.get(row.category)
        if req_mod and req_mod not in tenant.enabled_modules:
            continue
        row.read_at = now
        updated += 1
    if updated > 0:
        await session.flush()
    return updated


async def create_notification_if_absent(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
    recipient_user_id: uuid.UUID,
    category: str,
    title: str,
    body: str = "",
    action_url: str = "",
    required_permission: str = "",
    dedup_key: str | None = None,
) -> Notification | None:
    """Create a notification unless a matching deduplicated or unread alert already exists."""
    if dedup_key:
        existing = (
            await session.execute(
                select(Notification.id).where(
                    Notification.organization_id == organization_id,
                    Notification.recipient_user_id == recipient_user_id,
                    Notification.dedup_key == dedup_key,
                )
            )
        ).scalar_one_or_none()
    else:
        existing = (
            await session.execute(
                select(Notification.id).where(
                    Notification.organization_id == organization_id,
                    Notification.recipient_user_id == recipient_user_id,
                    Notification.category == category,
                    Notification.title == title,
                    Notification.action_url == action_url,
                    Notification.read_at.is_(None),
                )
            )
        ).scalar_one_or_none()
    if existing is not None:
        return None
    return await create_notification(
        session,
        organization_id=organization_id,
        recipient_user_id=recipient_user_id,
        category=category,
        title=title,
        body=body,
        action_url=action_url,
        required_permission=required_permission,
        dedup_key=dedup_key,
    )


async def notify_users_with_permission(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
    permission_code: str,
    exclude_user_id: uuid.UUID | None,
    category: str,
    title: str,
    body: str = "",
    action_url: str = "",
) -> int:
    """Notify active tenant members holding `permission_code`, excluding actor if desired."""
    user_ids = (
        await session.execute(
            select(Membership.user_id)
            .join(RolePermission, RolePermission.role_id == Membership.role_id)
            .join(Permission, Permission.id == RolePermission.permission_id)
            .where(
                Membership.organization_id == organization_id,
                Membership.status == "active",
                Permission.code == permission_code,
            )
            .distinct()
        )
    ).scalars().all()
    count = 0
    for uid in user_ids:
        if exclude_user_id is not None and uid == exclude_user_id:
            continue
        created = await create_notification_if_absent(
            session,
            organization_id=organization_id,
            recipient_user_id=uid,
            category=category,
            title=title,
            body=body,
            action_url=action_url,
            required_permission=permission_code,
        )
        if created is not None:
            count += 1
    return count
