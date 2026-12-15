"""External & MCP integration readiness endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import require_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.platform import IntegrationRead
from nbos.services.integration_service import list_integrations

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/integrations",
    tags=["Integrations"],
)


@router.get("", response_model=list[IntegrationRead])
async def list_integrations_endpoint(
    tenant: TenantContext = Depends(require_permission("integrations.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[IntegrationRead]:
    rows = await list_integrations(session, tenant=tenant)
    return [IntegrationRead.model_validate(r, from_attributes=True) for r in rows]
