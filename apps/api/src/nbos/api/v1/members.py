"""Team membership and invitation endpoints."""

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
    InvitationAcceptRequest,
    InvitationCreate,
    InvitationRead,
    MemberRead,
    MemberUpdate,
)
from nbos.services.organization_service import (
    accept_invitation,
    create_invitation,
    list_invitations,
    list_members,
    update_member,
)

router = APIRouter(tags=["Members & Invitations"])


@router.get("/api/v1/organizations/{org_id}/members", response_model=list[MemberRead])
async def list_members_endpoint(
    tenant: TenantContext = Depends(require_permission("members.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[MemberRead]:
    members = await list_members(session, tenant=tenant)
    return [
        MemberRead(
            membership_id=m.id,
            user_id=m.user_id,
            email=m.user.email,
            full_name=m.user.full_name,
            role_id=m.role_id,
            role_slug=m.role.slug,
            role_name=m.role.name,
            status=m.status,
            joined_at=m.joined_at,
        )
        for m in members
    ]


@router.patch(
    "/api/v1/organizations/{org_id}/members/{membership_id}",
    response_model=MemberRead,
)
async def update_member_endpoint(
    membership_id: uuid.UUID,
    payload: MemberUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("members.manage")),
    session: AsyncSession = Depends(get_db_session),
) -> MemberRead:
    m = await update_member(
        session,
        tenant=tenant,
        membership_id=membership_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return MemberRead(
        membership_id=m.id,
        user_id=m.user_id,
        email=m.user.email,
        full_name=m.user.full_name,
        role_id=m.role_id,
        role_slug=m.role.slug,
        role_name=m.role.name,
        status=m.status,
        joined_at=m.joined_at,
    )


@router.get(
    "/api/v1/organizations/{org_id}/invitations",
    response_model=list[InvitationRead],
)
async def list_invitations_endpoint(
    tenant: TenantContext = Depends(require_permission("members.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[InvitationRead]:
    invitations = await list_invitations(session, tenant=tenant)
    return [
        InvitationRead(
            id=inv.id,
            organization_id=inv.organization_id,
            email=inv.email,
            role_id=inv.role_id,
            role_name=inv.role.name,
            status=inv.status,
            expires_at=inv.expires_at,
            created_at=inv.created_at,
        )
        for inv in invitations
    ]


@router.post(
    "/api/v1/organizations/{org_id}/invitations",
    response_model=InvitationRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_invitation_endpoint(
    payload: InvitationCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("members.invite")),
    session: AsyncSession = Depends(get_db_session),
) -> InvitationRead:
    inv, raw_token = await create_invitation(
        session,
        tenant=tenant,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return InvitationRead(
        id=inv.id,
        organization_id=inv.organization_id,
        email=inv.email,
        role_id=inv.role_id,
        role_name=inv.role.name,
        status=inv.status,
        expires_at=inv.expires_at,
        created_at=inv.created_at,
        invitation_token=raw_token,
    )


@router.post("/api/v1/invitations/accept", status_code=status.HTTP_200_OK)
async def accept_invitation_endpoint(
    payload: InvitationAcceptRequest,
    request: Request,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    session: AsyncSession = Depends(get_db_session),
) -> dict[str, str]:
    membership = await accept_invitation(
        session,
        user=principal.user,
        raw_token=payload.token,
        session_id=principal.session_id,
        ip_address=get_client_ip(request),
    )
    return {
        "status": "accepted",
        "organization_id": str(membership.organization_id),
        "membership_id": str(membership.id),
    }
