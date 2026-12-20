"""Immutable tenant audit trail endpoint."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import require_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.common import PaginatedResponse
from nbos.schemas.platform import AuditEventRead
from nbos.services.audit_service import list_audit_events

router = APIRouter(prefix="/api/v1/organizations/{org_id}/audit-events", tags=["Audit"])


@router.get("", response_model=PaginatedResponse[AuditEventRead])
async def list_audit_events_endpoint(
    action: str | None = Query(default=None),
    outcome: str | None = Query(default=None),
    entity_type: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_permission("audit.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PaginatedResponse[AuditEventRead]:
    rows, total = await list_audit_events(
        session,
        tenant=tenant,
        action=action,
        outcome=outcome,
        entity_type=entity_type,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(
        items=[AuditEventRead.model_validate(row, from_attributes=True) for row in rows],
        total=total,
        limit=limit,
        offset=offset,
    )
