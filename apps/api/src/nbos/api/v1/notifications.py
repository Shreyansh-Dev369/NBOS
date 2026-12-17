"""Permission-aware tenant notification endpoints."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import require_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.platform import NotificationRead
from nbos.services.notification_service import (
    list_my_notifications,
    mark_all_notifications_read,
    mark_notification_read,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/notifications",
    tags=["Notifications"],
)


@router.get("", response_model=list[NotificationRead])
async def list_notifications_endpoint(
    unread_only: bool = Query(default=False),
    tenant: TenantContext = Depends(require_permission("notifications.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[NotificationRead]:
    rows = await list_my_notifications(session, tenant=tenant, unread_only=unread_only)
    return [NotificationRead.model_validate(r, from_attributes=True) for r in rows]


@router.post("/read-all")
async def mark_all_notifications_read_endpoint(
    tenant: TenantContext = Depends(require_permission("notifications.read")),
    session: AsyncSession = Depends(get_db_session),
) -> dict[str, int]:
    updated = await mark_all_notifications_read(session, tenant=tenant)
    await session.commit()
    return {"updated_count": updated}


@router.post("/{notification_id}/read", response_model=NotificationRead)
async def mark_notification_read_endpoint(
    notification_id: uuid.UUID,
    tenant: TenantContext = Depends(require_permission("notifications.read")),
    session: AsyncSession = Depends(get_db_session),
) -> NotificationRead:
    row = await mark_notification_read(
        session, tenant=tenant, notification_id=notification_id
    )
    await session.commit()
    return NotificationRead.model_validate(row, from_attributes=True)
