"""Organization creation, profile update, and active organization switching."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import (
    AuthenticatedPrincipal,
    get_client_ip,
    get_current_principal,
    require_permission,
)
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.organization import (
    OrganizationCreate,
    OrganizationRead,
    OrganizationUpdate,
)
from nbos.services.organization_service import (
    create_organization,
    get_organization,
    switch_active_organization,
    update_organization,
)

router = APIRouter(prefix="/api/v1/organizations", tags=["Organizations"])


@router.post("", response_model=OrganizationRead, status_code=status.HTTP_201_CREATED)
async def create_org_endpoint(
    payload: OrganizationCreate,
    request: Request,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    session: AsyncSession = Depends(get_db_session),
) -> OrganizationRead:
    org = await create_organization(
        session,
        creator=principal.user,
        session_id=principal.session_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return OrganizationRead.model_validate(org, from_attributes=True)


@router.get("/{org_id}", response_model=OrganizationRead)
async def get_org_endpoint(
    tenant: TenantContext = Depends(require_permission("org.read")),
    session: AsyncSession = Depends(get_db_session),
) -> OrganizationRead:
    org = await get_organization(session, tenant=tenant)
    return OrganizationRead.model_validate(org, from_attributes=True)


@router.patch("/{org_id}", response_model=OrganizationRead)
async def update_org_endpoint(
    payload: OrganizationUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("org.update")),
    session: AsyncSession = Depends(get_db_session),
) -> OrganizationRead:
    org = await update_organization(
        session,
        tenant=tenant,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return OrganizationRead.model_validate(org, from_attributes=True)


@router.post("/{org_id}/switch", status_code=status.HTTP_204_NO_CONTENT)
async def switch_org_endpoint(
    org_id: uuid.UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    session: AsyncSession = Depends(get_db_session),
) -> None:
    await switch_active_organization(
        session,
        user_id=principal.user.id,
        session_id=principal.session_id,
        organization_id=org_id,
    )
