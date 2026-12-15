"""Authentication, password verification, session management, and token rotation."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.config import Settings
from nbos.core.errors import AuthenticationError, ConflictError
from nbos.core.security import (
    create_access_token,
    generate_opaque_token,
    hash_opaque_token,
    hash_password,
    validate_password_strength,
    verify_password,
)
from nbos.db.models import (
    Membership,
    OrganizationModule,
    Role,
    RolePermission,
    User,
    UserSession,
)
from nbos.schemas.auth import MembershipSummary, UserRead
from nbos.services.audit_service import record_audit_event


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def user_to_schema(user: User) -> UserRead:
    return UserRead(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        is_active=user.is_active,
        created_at=user.created_at,
    )


async def build_user_memberships(
    session: AsyncSession, user_id: uuid.UUID
) -> list[MembershipSummary]:
    stmt = (
        select(Membership)
        .where(Membership.user_id == user_id, Membership.status == "active")
        .options(
            selectinload(Membership.organization),
            selectinload(Membership.role)
            .selectinload(Role.role_permissions)
            .selectinload(RolePermission.permission),
        )
    )
    memberships = (await session.execute(stmt)).scalars().all()
    if not memberships:
        return []

    org_ids = [m.organization_id for m in memberships]
    mod_rows = (
        await session.execute(
            select(OrganizationModule).where(
                OrganizationModule.organization_id.in_(org_ids),
                OrganizationModule.enabled.is_(True),
            )
        )
    ).scalars().all()
    enabled_by_org: dict[uuid.UUID, list[str]] = {}
    for row in mod_rows:
        enabled_by_org.setdefault(row.organization_id, []).append(row.module_code)

    summaries: list[MembershipSummary] = []
    for m in memberships:
        perms = sorted(rp.permission.code for rp in m.role.role_permissions)
        summaries.append(
            MembershipSummary(
                membership_id=m.id,
                organization_id=m.organization_id,
                organization_name=m.organization.name,
                organization_slug=m.organization.slug,
                role_slug=m.role.slug,
                role_name=m.role.name,
                permissions=perms,
                enabled_modules=sorted(enabled_by_org.get(m.organization_id, [])),
            )
        )
    return summaries


async def register_user(
    session: AsyncSession,
    *,
    email: str,
    full_name: str,
    password: str,
    settings: Settings,
    ip_address: str,
    user_agent: str,
) -> tuple[User, UserSession, str, str, list[MembershipSummary]]:
    normalized_email = email.strip().lower()
    validate_password_strength(password)

    existing = (
        await session.execute(select(User).where(User.email == normalized_email))
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError("An account with this email already exists.")

    user = User(
        email=normalized_email,
        full_name=full_name.strip(),
        password_hash=hash_password(password),
        is_active=True,
    )
    session.add(user)
    await session.flush()

    refresh_token = generate_opaque_token()
    user_session = UserSession(
        user_id=user.id,
        active_organization_id=None,
        refresh_token_hash=hash_opaque_token(refresh_token),
        ip_address=ip_address,
        user_agent=user_agent[:255],
        expires_at=datetime.now(UTC) + timedelta(days=settings.jwt_refresh_ttl_days),
    )
    session.add(user_session)
    await session.flush()

    await record_audit_event(
        session,
        action="auth.register",
        entity_type="user",
        entity_id=str(user.id),
        actor_user_id=user.id,
        ip_address=ip_address,
        metadata={"email": normalized_email},
    )
    await session.commit()

    access_token = create_access_token(
        user_id=str(user.id),
        session_id=str(user_session.id),
        settings=settings,
    )
    return user, user_session, access_token, refresh_token, []


async def login_user(
    session: AsyncSession,
    *,
    email: str,
    password: str,
    settings: Settings,
    ip_address: str,
    user_agent: str,
) -> tuple[User, UserSession, str, str, list[MembershipSummary]]:
    normalized_email = email.strip().lower()
    user = (
        await session.execute(select(User).where(User.email == normalized_email))
    ).scalar_one_or_none()

    if user is None or not verify_password(password, user.password_hash):
        await record_audit_event(
            session,
            action="auth.login",
            entity_type="user",
            entity_id=str(user.id) if user else "",
            actor_user_id=user.id if user else None,
            outcome="denied",
            ip_address=ip_address,
            metadata={"email": normalized_email, "reason": "invalid_credentials"},
        )
        await session.commit()
        raise AuthenticationError("Invalid email or password.")

    if not user.is_active:
        raise AuthenticationError("Account is disabled.")

    memberships = await build_user_memberships(session, user.id)
    default_org_id = memberships[0].organization_id if memberships else None

    refresh_token = generate_opaque_token()
    user_session = UserSession(
        user_id=user.id,
        active_organization_id=default_org_id,
        refresh_token_hash=hash_opaque_token(refresh_token),
        ip_address=ip_address,
        user_agent=user_agent[:255],
        expires_at=datetime.now(UTC) + timedelta(days=settings.jwt_refresh_ttl_days),
    )
    session.add(user_session)
    await session.flush()

    await record_audit_event(
        session,
        action="auth.login",
        entity_type="session",
        entity_id=str(user_session.id),
        organization_id=default_org_id,
        actor_user_id=user.id,
        ip_address=ip_address,
    )
    await session.commit()

    access_token = create_access_token(
        user_id=str(user.id),
        session_id=str(user_session.id),
        settings=settings,
        active_organization_id=str(default_org_id) if default_org_id else None,
    )
    return user, user_session, access_token, refresh_token, memberships


async def refresh_user_session(
    session: AsyncSession,
    *,
    refresh_token: str,
    settings: Settings,
    ip_address: str,
) -> tuple[User, UserSession, str, str, list[MembershipSummary]]:
    token_hash = hash_opaque_token(refresh_token)
    user_session = (
        await session.execute(
            select(UserSession)
            .where(UserSession.refresh_token_hash == token_hash)
            .options(selectinload(UserSession.user))
        )
    ).scalar_one_or_none()

    if user_session is None:
        raise AuthenticationError("Refresh token is invalid.")
    if user_session.revoked_at is not None:
        raise AuthenticationError("Session has been revoked.")
    if _as_utc(user_session.expires_at) <= datetime.now(UTC):
        raise AuthenticationError("Refresh token has expired.")
    if not user_session.user.is_active:
        raise AuthenticationError("Account is disabled.")

    new_refresh_token = generate_opaque_token()
    user_session.refresh_token_hash = hash_opaque_token(new_refresh_token)
    user_session.last_used_at = datetime.now(UTC)
    user_session.expires_at = datetime.now(UTC) + timedelta(days=settings.jwt_refresh_ttl_days)

    memberships = await build_user_memberships(session, user_session.user_id)
    if user_session.active_organization_id is not None and not any(
        m.organization_id == user_session.active_organization_id for m in memberships
    ):
        user_session.active_organization_id = (
            memberships[0].organization_id if memberships else None
        )

    await record_audit_event(
        session,
        action="auth.refresh",
        entity_type="session",
        entity_id=str(user_session.id),
        organization_id=user_session.active_organization_id,
        actor_user_id=user_session.user_id,
        ip_address=ip_address,
    )
    await session.commit()

    access_token = create_access_token(
        user_id=str(user_session.user_id),
        session_id=str(user_session.id),
        settings=settings,
        active_organization_id=(
            str(user_session.active_organization_id)
            if user_session.active_organization_id
            else None
        ),
    )
    return user_session.user, user_session, access_token, new_refresh_token, memberships


async def logout_user_session(
    session: AsyncSession,
    *,
    session_id: uuid.UUID,
    user_id: uuid.UUID,
    ip_address: str,
) -> None:
    user_session = (
        await session.execute(
            select(UserSession).where(
                UserSession.id == session_id,
                UserSession.user_id == user_id,
            )
        )
    ).scalar_one_or_none()
    if user_session is not None and user_session.revoked_at is None:
        user_session.revoked_at = datetime.now(UTC)
        await record_audit_event(
            session,
            action="auth.logout",
            entity_type="session",
            entity_id=str(user_session.id),
            organization_id=user_session.active_organization_id,
            actor_user_id=user_id,
            ip_address=ip_address,
        )
        await session.commit()
