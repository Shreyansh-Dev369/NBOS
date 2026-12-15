"""Per-tenant module registry and configuration endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.platform import ModuleConfigureRequest, ModuleRead
from nbos.services.module_service import configure_module, list_organization_modules

router = APIRouter(prefix="/api/v1/organizations/{org_id}/modules", tags=["Modules"])


@router.get("", response_model=list[ModuleRead])
async def list_modules_endpoint(
    tenant: TenantContext = Depends(require_permission("modules.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[ModuleRead]:
    return await list_organization_modules(session, tenant=tenant)


@router.put("/{module_code}", response_model=ModuleRead)
async def configure_module_endpoint(
    module_code: str,
    payload: ModuleConfigureRequest,
    request: Request,
    tenant: TenantContext = Depends(require_permission("modules.configure")),
    session: AsyncSession = Depends(get_db_session),
) -> ModuleRead:
    return await configure_module(
        session,
        tenant=tenant,
        module_code=module_code,
        payload=payload,
        ip_address=get_client_ip(request),
    )
