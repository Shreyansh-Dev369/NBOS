"""Organization lifecycle, RBAC role management, memberships, and invitations."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.errors import AuthorizationError, ConflictError, NotFoundError, ValidationError
from nbos.core.security import generate_opaque_token, hash_opaque_token
from nbos.db.models import (
    IntegrationConfig,
    Invitation,
    Membership,
    Organization,
    OrganizationModule,
    Role,
    RolePermission,
    User,
    UserSession,
)
from nbos.db.repository import TenantContext
from nbos.domain.modules import MODULE_CATALOG, MODULES_BY_CODE, find_missing_prerequisites
from nbos.domain.permissions import SYSTEM_ROLE_DEFINITIONS, VALID_PERMISSION_CODES
from nbos.schemas.organization import (
    InvitationCreate,
    MemberUpdate,
    OrganizationCreate,
    OrganizationUpdate,
    RoleCreate,
    RoleUpdate,
)
from nbos.services.audit_service import record_audit_event
from nbos.services.catalog_seed import ensure_catalog_seeded
from nbos.services.notification_service import create_notification

_INITIAL_INTEGRATIONS: tuple[tuple[str, str, dict[str, object]], ...] = (
    ("email_smtp", "Transactional & Inbound Email (SMTP/IMAP)", {"protocol": "smtp"}),
    ("calendar_google", "Google Calendar Sync", {"protocol": "oauth2"}),
    ("whatsapp_business", "WhatsApp Business Cloud API", {"protocol": "webhook"}),
    ("mcp_gateway", "Model Context Protocol (MCP) Gateway", {"protocol": "mcp"}),
)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


async def create_organization(
    session: AsyncSession,
    *,
    creator: User,
    session_id: uuid.UUID | None,
    payload: OrganizationCreate,
    ip_address: str,
) -> Organization:
    existing = (
        await session.execute(select(Organization).where(Organization.slug == payload.slug))
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError(f"Organization slug '{payload.slug}' is already taken.")

    perms_by_code = await ensure_catalog_seeded(session)

    requested_modules: set[str]
    if payload.enabled_modules is not None:
        unknown = [m for m in payload.enabled_modules if m not in MODULES_BY_CODE]
        if unknown:
            raise ValidationError(f"Unknown module code(s): {', '.join(unknown)}")
        requested_modules = set(payload.enabled_modules)
        for mod_code in requested_modules:
            missing = find_missing_prerequisites(
                module_code=mod_code, currently_enabled=requested_modules
            )
            if missing:
                raise ValidationError(
                    f"Module '{mod_code}' requires prerequisite module(s): {', '.join(missing)}"
                )
    else:
        requested_modules = {m.code for m in MODULE_CATALOG if m.default_enabled}

    org = Organization(
        name=payload.name.strip(),
        slug=payload.slug,
        industry=payload.industry.strip(),
        timezone=payload.timezone.strip(),
        currency=payload.currency.upper(),
        status="active",
    )
    session.add(org)
    await session.flush()

    owner_role: Role | None = None
    for role_slug, spec in SYSTEM_ROLE_DEFINITIONS.items():
        role = Role(
            organization_id=org.id,
            slug=role_slug,
            name=str(spec["name"]),
            description=str(spec["description"]),
            is_system=True,
        )
        session.add(role)
        await session.flush()
        for perm_code in spec["permissions"]:  # type: ignore[attr-defined]
            session.add(RolePermission(role_id=role.id, permission_id=perms_by_code[perm_code].id))
        if role_slug == "owner":
            owner_role = role

    if owner_role is None:
        raise RuntimeError("Owner role failed to initialize during organization setup.")
    membership = Membership(
        organization_id=org.id,
        user_id=creator.id,
        role_id=owner_role.id,
        status="active",
    )
    session.add(membership)

    for mod_spec in MODULE_CATALOG:
        session.add(
            OrganizationModule(
                organization_id=org.id,
                module_code=mod_spec.code,
                enabled=mod_spec.code in requested_modules,
                config_json={},
                updated_by_user_id=creator.id,
            )
        )

    for provider_code, display_name, pub_cfg in _INITIAL_INTEGRATIONS:
        session.add(
            IntegrationConfig(
                organization_id=org.id,
                provider_code=provider_code,
                display_name=display_name,
                status="disconnected",
                config_public_json=pub_cfg,
                secret_reference="",
            )
        )

    if session_id is not None:
        user_session = (
            await session.execute(select(UserSession).where(UserSession.id == session_id))
        ).scalar_one_or_none()
        if user_session is not None and user_session.user_id == creator.id:
            user_session.active_organization_id = org.id

    await create_notification(
        session,
        organization_id=org.id,
        recipient_user_id=creator.id,
        category="workspace",
        title=f"Workspace '{org.name}' initialized",
        body="Configure modules, invite team members, and review role permissions.",
        action_url="/app/modules",
    )

    await record_audit_event(
        session,
        action="organization.create",
        entity_type="organization",
        entity_id=str(org.id),
        organization_id=org.id,
        actor_user_id=creator.id,
        ip_address=ip_address,
        metadata={"slug": org.slug, "enabled_modules": sorted(requested_modules)},
    )
    await session.commit()
    await session.refresh(org)
    return org


async def get_organization(session: AsyncSession, *, tenant: TenantContext) -> Organization:
    org = (
        await session.execute(select(Organization).where(Organization.id == tenant.organization_id))
    ).scalar_one_or_none()
    if org is None:
        raise NotFoundError("Organization was not found.")
    return org


async def update_organization(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: OrganizationUpdate,
    ip_address: str,
) -> Organization:
    org = await get_organization(session, tenant=tenant)
    changes: dict[str, str] = {}
    if payload.name is not None:
        org.name = payload.name.strip()
        changes["name"] = org.name
    if payload.industry is not None:
        org.industry = payload.industry.strip()
        changes["industry"] = org.industry
    if payload.timezone is not None:
        org.timezone = payload.timezone.strip()
        changes["timezone"] = org.timezone
    if payload.currency is not None:
        org.currency = payload.currency.upper()
        changes["currency"] = org.currency

    await record_audit_event(
        session,
        action="organization.update",
        entity_type="organization",
        entity_id=str(org.id),
        organization_id=org.id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata=changes,
    )
    await session.commit()
    await session.refresh(org)
    return org


async def switch_active_organization(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    session_id: uuid.UUID,
    organization_id: uuid.UUID,
    ip_address: str = "",
) -> None:
    membership = (
        await session.execute(
            select(Membership).where(
                Membership.user_id == user_id,
                Membership.organization_id == organization_id,
                Membership.status == "active",
            )
        )
    ).scalar_one_or_none()
    if membership is None:
        raise NotFoundError("Organization membership was not found.")

    user_session = (
        await session.execute(
            select(UserSession).where(
                UserSession.id == session_id,
                UserSession.user_id == user_id,
            )
        )
    ).scalar_one_or_none()
    if user_session is not None:
        user_session.active_organization_id = organization_id
        await record_audit_event(
            session,
            action="organization.switch",
            entity_type="organization",
            entity_id=str(organization_id),
            organization_id=organization_id,
            actor_user_id=user_id,
            ip_address=ip_address,
            metadata={"session_id": str(session_id)},
        )
        await session.commit()


async def list_members(session: AsyncSession, *, tenant: TenantContext) -> list[Membership]:
    stmt = (
        select(Membership)
        .where(Membership.organization_id == tenant.organization_id)
        .options(selectinload(Membership.user), selectinload(Membership.role))
        .order_by(Membership.joined_at.asc())
    )
    return list((await session.execute(stmt)).scalars().all())


def _ensure_role_assignable(tenant: TenantContext, role: Role, *, verb: str) -> None:
    """Prevent non-owners from assigning owner role or permissions beyond their own grant."""
    if tenant.role_slug == "owner":
        return
    if role.slug == "owner":
        raise AuthorizationError(f"Only an Organization Owner can {verb} the Owner role.")
    role_perms = {rp.permission.code for rp in role.role_permissions if rp.permission}
    escalated = sorted(role_perms - set(tenant.permissions))
    if escalated:
        raise AuthorizationError(
            f"Cannot {verb} a role granting permissions you do not hold: {', '.join(escalated)}"
        )


async def update_member(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    membership_id: uuid.UUID,
    payload: MemberUpdate,
    ip_address: str,
) -> Membership:
    stmt = (
        select(Membership)
        .where(
            Membership.id == membership_id,
            Membership.organization_id == tenant.organization_id,
        )
        .options(selectinload(Membership.user), selectinload(Membership.role))
    )
    membership = (await session.execute(stmt)).scalar_one_or_none()
    if membership is None:
        raise NotFoundError("Member was not found in this organization.")

    if membership.role.slug == "owner" and tenant.role_slug != "owner":
        raise AuthorizationError("Only an Organization Owner can modify an Owner membership.")

    new_role: Role | None = None
    if payload.role_id is not None:
        new_role = (
            await session.execute(
                select(Role)
                .where(
                    Role.id == payload.role_id,
                    Role.organization_id == tenant.organization_id,
                )
                .options(
                    selectinload(Role.role_permissions).selectinload(RolePermission.permission)
                )
            )
        ).scalar_one_or_none()
        if new_role is None:
            raise ValidationError("Target role does not belong to this organization.")
        _ensure_role_assignable(tenant, new_role, verb="assign")

    # Guard against removing or suspending the final active owner
    if membership.role.slug == "owner" and (
        (payload.status == "suspended") or (new_role is not None and new_role.slug != "owner")
    ):
        owner_count_stmt = (
            select(func.count(Membership.id))
            .join(Role, Membership.role_id == Role.id)
            .where(
                Membership.organization_id == tenant.organization_id,
                Membership.status == "active",
                Role.slug == "owner",
            )
        )
        owner_count = int((await session.execute(owner_count_stmt)).scalar_one())
        if owner_count <= 1:
            raise ConflictError("Cannot demote or suspend the sole active Organization Owner.")

    if new_role is not None:
        membership.role_id = new_role.id
        membership.role = new_role
    if payload.status is not None:
        membership.status = payload.status

    await record_audit_event(
        session,
        action="member.update",
        entity_type="membership",
        entity_id=str(membership.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={
            "target_user_id": str(membership.user_id),
            "role_slug": membership.role.slug,
            "status": membership.status,
        },
    )
    await session.commit()
    await session.refresh(membership)
    return membership


async def list_roles(session: AsyncSession, *, tenant: TenantContext) -> list[Role]:
    stmt = (
        select(Role)
        .where(Role.organization_id == tenant.organization_id)
        .options(selectinload(Role.role_permissions).selectinload(RolePermission.permission))
        .order_by(Role.is_system.desc(), Role.name.asc())
    )
    return list((await session.execute(stmt)).scalars().all())


async def create_custom_role(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: RoleCreate,
    ip_address: str,
) -> Role:
    invalid = [p for p in payload.permissions if p not in VALID_PERMISSION_CODES]
    if invalid:
        raise ValidationError(f"Unknown permission code(s): {', '.join(invalid)}")
    if tenant.role_slug != "owner":
        escalated = sorted(set(payload.permissions) - set(tenant.permissions))
        if escalated:
            raise AuthorizationError(
                "Cannot create a role with permissions you do not hold: " + ", ".join(escalated)
            )

    existing = (
        await session.execute(
            select(Role).where(
                Role.organization_id == tenant.organization_id,
                Role.slug == payload.slug,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError(f"Role slug '{payload.slug}' already exists in this organization.")

    perms_by_code = await ensure_catalog_seeded(session)
    role = Role(
        organization_id=tenant.organization_id,
        slug=payload.slug,
        name=payload.name.strip(),
        description=payload.description.strip(),
        is_system=False,
    )
    session.add(role)
    await session.flush()

    for code in sorted(set(payload.permissions)):
        session.add(RolePermission(role_id=role.id, permission_id=perms_by_code[code].id))

    await record_audit_event(
        session,
        action="role.create",
        entity_type="role",
        entity_id=str(role.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"slug": role.slug, "permissions": sorted(set(payload.permissions))},
    )
    await session.commit()
    stmt = (
        select(Role)
        .where(Role.id == role.id)
        .options(selectinload(Role.role_permissions).selectinload(RolePermission.permission))
    )
    return (await session.execute(stmt)).scalar_one()


async def update_custom_role(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    role_id: uuid.UUID,
    payload: RoleUpdate,
    ip_address: str,
) -> Role:
    stmt = (
        select(Role)
        .where(Role.id == role_id, Role.organization_id == tenant.organization_id)
        .options(selectinload(Role.role_permissions).selectinload(RolePermission.permission))
    )
    role = (await session.execute(stmt)).scalar_one_or_none()
    if role is None:
        raise NotFoundError("Role was not found in this organization.")
    if role.is_system:
        raise ConflictError(
            "System roles cannot be modified directly. Create a custom role instead."
        )

    if payload.name is not None:
        role.name = payload.name.strip()
    if payload.description is not None:
        role.description = payload.description.strip()
    if payload.permissions is not None:
        invalid = [p for p in payload.permissions if p not in VALID_PERMISSION_CODES]
        if invalid:
            raise ValidationError(f"Unknown permission code(s): {', '.join(invalid)}")
        if tenant.role_slug != "owner":
            escalated = sorted(set(payload.permissions) - set(tenant.permissions))
            if escalated:
                raise AuthorizationError(
                    "Cannot grant permissions you do not hold: " + ", ".join(escalated)
                )
        perms_by_code = await ensure_catalog_seeded(session)
        for existing_rp in list(role.role_permissions):
            await session.delete(existing_rp)
        await session.flush()
        for code in sorted(set(payload.permissions)):
            session.add(RolePermission(role_id=role.id, permission_id=perms_by_code[code].id))

    await record_audit_event(
        session,
        action="role.update",
        entity_type="role",
        entity_id=str(role.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"slug": role.slug},
    )
    await session.commit()
    return (await session.execute(stmt)).scalar_one()


async def sync_system_roles_for_org(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
) -> None:
    """Idempotently ensure system roles contain all canonical permissions for their tier."""
    perms_by_code = await ensure_catalog_seeded(session)
    roles = (
        (
            await session.execute(
                select(Role)
                .where(Role.organization_id == organization_id, Role.is_system.is_(True))
                .options(
                    selectinload(Role.role_permissions).selectinload(RolePermission.permission)
                )
            )
        )
        .scalars()
        .all()
    )
    by_slug = {r.slug: r for r in roles}
    for slug, spec in SYSTEM_ROLE_DEFINITIONS.items():
        role = by_slug.get(slug)
        if role is None:
            role = Role(
                organization_id=organization_id,
                slug=slug,
                name=str(spec["name"]),
                description=str(spec["description"]),
                is_system=True,
            )
            session.add(role)
            await session.flush()
            existing_codes: set[str] = set()
        else:
            existing_codes = {rp.permission.code for rp in role.role_permissions if rp.permission}
        raw_perms = spec["permissions"]
        desired = set(raw_perms) if isinstance(raw_perms, (tuple, list, set, frozenset)) else set()
        for code in sorted(desired - existing_codes):
            session.add(RolePermission(role_id=role.id, permission_id=perms_by_code[code].id))
    await session.flush()


async def create_invitation(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: InvitationCreate,
    ip_address: str,
) -> tuple[Invitation, str]:
    normalized_email = payload.email.strip().lower()
    role = (
        await session.execute(
            select(Role)
            .where(
                Role.id == payload.role_id,
                Role.organization_id == tenant.organization_id,
            )
            .options(selectinload(Role.role_permissions).selectinload(RolePermission.permission))
        )
    ).scalar_one_or_none()
    if role is None:
        raise ValidationError("Selected role does not belong to this organization.")
    _ensure_role_assignable(tenant, role, verb="invite with")

    existing_member = (
        await session.execute(
            select(Membership)
            .join(User, Membership.user_id == User.id)
            .where(
                Membership.organization_id == tenant.organization_id,
                User.email == normalized_email,
            )
        )
    ).scalar_one_or_none()
    if existing_member is not None:
        raise ConflictError("User is already a member of this organization.")

    raw_token = generate_opaque_token()
    invitation = Invitation(
        organization_id=tenant.organization_id,
        email=normalized_email,
        role_id=role.id,
        invited_by_user_id=tenant.user_id,
        token_hash=hash_opaque_token(raw_token),
        status="pending",
        expires_at=datetime.now(UTC) + timedelta(days=7),
    )
    session.add(invitation)
    await session.flush()

    await record_audit_event(
        session,
        action="invitation.create",
        entity_type="invitation",
        entity_id=str(invitation.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"email": normalized_email, "role_slug": role.slug},
    )
    await session.commit()
    stmt = (
        select(Invitation)
        .where(Invitation.id == invitation.id)
        .options(selectinload(Invitation.role))
    )
    loaded = (await session.execute(stmt)).scalar_one()
    return loaded, raw_token


async def list_invitations(session: AsyncSession, *, tenant: TenantContext) -> list[Invitation]:
    stmt = (
        select(Invitation)
        .where(Invitation.organization_id == tenant.organization_id)
        .options(selectinload(Invitation.role))
        .order_by(Invitation.created_at.desc())
    )
    return list((await session.execute(stmt)).scalars().all())


async def accept_invitation(
    session: AsyncSession,
    *,
    user: User,
    raw_token: str,
    session_id: uuid.UUID | None,
    ip_address: str,
) -> Membership:
    token_hash = hash_opaque_token(raw_token)
    invitation = (
        await session.execute(
            select(Invitation)
            .where(Invitation.token_hash == token_hash)
            .options(selectinload(Invitation.role), selectinload(Invitation.organization))
        )
    ).scalar_one_or_none()
    if invitation is None:
        raise NotFoundError("Invitation token is invalid.")
    if invitation.status != "pending":
        raise ConflictError(f"Invitation has already been {invitation.status}.")
    if _as_utc(invitation.expires_at) <= datetime.now(UTC):
        invitation.status = "expired"
        await session.commit()
        raise ValidationError("Invitation has expired.")
    if invitation.email.lower() != user.email.lower():
        raise ValidationError("Signed-in account email does not match the invited email address.")

    existing_member = (
        await session.execute(
            select(Membership).where(
                Membership.organization_id == invitation.organization_id,
                Membership.user_id == user.id,
            )
        )
    ).scalar_one_or_none()
    if existing_member is not None:
        raise ConflictError("You are already a member of this organization.")

    membership = Membership(
        organization_id=invitation.organization_id,
        user_id=user.id,
        role_id=invitation.role_id,
        status="active",
    )
    session.add(membership)
    invitation.status = "accepted"
    invitation.accepted_at = datetime.now(UTC)

    if session_id is not None:
        user_session = (
            await session.execute(select(UserSession).where(UserSession.id == session_id))
        ).scalar_one_or_none()
        if user_session is not None and user_session.user_id == user.id:
            user_session.active_organization_id = invitation.organization_id

    await create_notification(
        session,
        organization_id=invitation.organization_id,
        recipient_user_id=user.id,
        category="membership",
        title=f"Joined {invitation.organization.name}",
        body=f"Your role is {invitation.role.name}.",
        action_url="/app",
    )

    await record_audit_event(
        session,
        action="invitation.accept",
        entity_type="membership",
        entity_id=str(invitation.id),
        organization_id=invitation.organization_id,
        actor_user_id=user.id,
        ip_address=ip_address,
        metadata={"role_slug": invitation.role.slug},
    )
    await session.commit()
    await session.refresh(membership)
    return membership
