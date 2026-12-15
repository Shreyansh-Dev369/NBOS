"""Organization roles and canonical permission catalog endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, get_current_principal, require_permission
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.domain.permissions import PERMISSION_CATALOG
from nbos.schemas.organization import PermissionRead, RoleCreate, RoleRead
from nbos.services.organization_service import create_custom_role, list_roles

router = APIRouter(tags=["Roles & Permissions"])


@router.get(
    "/api/v1/permissions",
    response_model=list[PermissionRead],
    dependencies=[Depends(get_current_principal)],
)
async def list_permission_catalog_endpoint() -> list[PermissionRead]:
    return [
        PermissionRead(
            code=p.code,
            module_code=p.module_code,
            description=p.description,
        )
        for p in PERMISSION_CATALOG
    ]


@router.get("/api/v1/organizations/{org_id}/roles", response_model=list[RoleRead])
async def list_roles_endpoint(
    tenant: TenantContext = Depends(require_permission("roles.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[RoleRead]:
    roles = await list_roles(session, tenant=tenant)
    return [
        RoleRead(
            id=r.id,
            organization_id=r.organization_id,
            slug=r.slug,
            name=r.name,
            description=r.description,
            is_system=r.is_system,
            permissions=sorted(rp.permission.code for rp in r.role_permissions),
        )
        for r in roles
    ]


@router.post(
    "/api/v1/organizations/{org_id}/roles",
    response_model=RoleRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_role_endpoint(
    payload: RoleCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("roles.manage")),
    session: AsyncSession = Depends(get_db_session),
) -> RoleRead:
    role = await create_custom_role(
        session,
        tenant=tenant,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return RoleRead(
        id=role.id,
        organization_id=role.organization_id,
        slug=role.slug,
        name=role.name,
        description=role.description,
        is_system=role.is_system,
        permissions=sorted(rp.permission.code for rp in role.role_permissions),
    )
