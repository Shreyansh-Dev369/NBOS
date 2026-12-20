"""Authentication, password verification, session management, and token rotation."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.config import Settings
from nbos.core.errors import AuthenticationError, ConflictError, NotFoundError, ValidationError
from nbos.core.security import (
    create_access_token,
    generate_opaque_token,
    hash_opaque_token,
    hash_password,
    password_needs_rehash,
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
        preferences=dict(user.preferences_json or {}),
    )


_ALLOWED_PREF_KEYS: dict[str, set[str] | None] = {
    "theme": {"light", "dark"},
    "sidebar_collapsed": None,  # bool
    "date_format": {"iso", "short", "eu"},
    "density": {"comfortable", "compact"},
    "timezone_display": {"org", "local"},
}


async def update_user_profile(
    session: AsyncSession,
    *,
    user: User,
    full_name: str | None,
    preferences: dict[str, Any] | None,
    active_organization_id: uuid.UUID | None,
    ip_address: str,
) -> User:
    if full_name is not None:
        cleaned_name = full_name.strip()
        if len(cleaned_name) < 2:
            raise ValidationError("Full name must be at least 2 characters.")
        user.full_name = cleaned_name

    if preferences is not None:
        merged = dict(user.preferences_json or {})
        for key, value in preferences.items():
            if key not in _ALLOWED_PREF_KEYS:
                raise ValidationError(f"Unsupported preference key '{key}'.")
            allowed_values = _ALLOWED_PREF_KEYS[key]
            if allowed_values is None:
                if not isinstance(value, bool):
                    raise ValidationError(f"Preference '{key}' must be a boolean.")
                merged[key] = value
            else:
                if not isinstance(value, str) or value not in allowed_values:
                    raise ValidationError(
                        f"Preference '{key}' must be one of: {', '.join(sorted(allowed_values))}."
                    )
                merged[key] = value
        user.preferences_json = merged

    await record_audit_event(
        session,
        action="auth.profile.update",
        entity_type="user",
        entity_id=str(user.id),
        organization_id=active_organization_id,
        actor_user_id=user.id,
        ip_address=ip_address,
        metadata={
            "updated_full_name": full_name is not None,
            "updated_preferences": preferences is not None,
        },
    )
    await session.commit()
    await session.refresh(user)
    return user


async def change_user_password(
    session: AsyncSession,
    *,
    user: User,
    current_password: str,
    new_password: str,
    active_organization_id: uuid.UUID | None,
    current_session_id: uuid.UUID | None = None,
    ip_address: str,
) -> None:
    if not verify_password(current_password, user.password_hash):
        await record_audit_event(
            session,
            action="auth.password.change",
            entity_type="user",
            entity_id=str(user.id),
            organization_id=active_organization_id,
            actor_user_id=user.id,
            outcome="denied",
            ip_address=ip_address,
            metadata={"reason": "invalid_current_password"},
        )
        await session.commit()
        raise AuthenticationError("Current password is incorrect.")
    if current_password == new_password:
        raise ValidationError("New password must differ from current password.")
    validate_password_strength(new_password)
    user.password_hash = hash_password(new_password)

    # Revoke any other active refresh sessions on credential rotation
    other_stmt = select(UserSession).where(
        UserSession.user_id == user.id,
        UserSession.revoked_at.is_(None),
    )
    if current_session_id is not None:
        other_stmt = other_stmt.where(UserSession.id != current_session_id)
    now = datetime.now(UTC)
    revoked_count = 0
    for s in (await session.execute(other_stmt)).scalars().all():
        s.revoked_at = now
        revoked_count += 1

    await record_audit_event(
        session,
        action="auth.password.change",
        entity_type="user",
        entity_id=str(user.id),
        organization_id=active_organization_id,
        actor_user_id=user.id,
        ip_address=ip_address,
        metadata={"revoked_other_sessions": revoked_count},
    )
    await session.commit()


async def list_user_sessions(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
) -> list[UserSession]:
    now = datetime.now(UTC)
    rows = (
        await session.execute(
            select(UserSession)
            .where(
                UserSession.user_id == user_id,
                UserSession.revoked_at.is_(None),
            )
            .order_by(UserSession.last_used_at.desc())
        )
    ).scalars().all()
    return [row for row in rows if _as_utc(row.expires_at) > now]


async def revoke_user_session(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    target_session_id: uuid.UUID,
    active_organization_id: uuid.UUID | None,
    ip_address: str,
) -> None:
    target = (
        await session.execute(
            select(UserSession).where(
                UserSession.id == target_session_id,
                UserSession.user_id == user_id,
            )
        )
    ).scalar_one_or_none()
    if target is None:
        raise NotFoundError("Session was not found.")
    if target.revoked_at is None:
        target.revoked_at = datetime.now(UTC)
        await record_audit_event(
            session,
            action="auth.session.revoke",
            entity_type="session",
            entity_id=str(target.id),
            organization_id=active_organization_id,
            actor_user_id=user_id,
            ip_address=ip_address,
        )
        await session.commit()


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
        await record_audit_event(
            session,
            action="auth.login",
            entity_type="user",
            entity_id=str(user.id),
            actor_user_id=user.id,
            outcome="denied",
            ip_address=ip_address,
            metadata={"email": normalized_email, "reason": "account_disabled"},
        )
        await session.commit()
        raise AuthenticationError("Account is disabled.")

    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(password)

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
        await record_audit_event(
            session,
            action="auth.refresh",
            entity_type="session",
            entity_id="",
            outcome="denied",
            ip_address=ip_address,
            metadata={"reason": "invalid_refresh_token"},
        )
        await session.commit()
        raise AuthenticationError("Refresh token is invalid.")
    if user_session.revoked_at is not None:
        await record_audit_event(
            session,
            action="auth.refresh",
            entity_type="session",
            entity_id=str(user_session.id),
            organization_id=user_session.active_organization_id,
            actor_user_id=user_session.user_id,
            outcome="denied",
            ip_address=ip_address,
            metadata={"reason": "session_revoked"},
        )
        await session.commit()
        raise AuthenticationError("Session has been revoked.")
    if _as_utc(user_session.expires_at) <= datetime.now(UTC):
        await record_audit_event(
            session,
            action="auth.refresh",
            entity_type="session",
            entity_id=str(user_session.id),
            organization_id=user_session.active_organization_id,
            actor_user_id=user_session.user_id,
            outcome="denied",
            ip_address=ip_address,
            metadata={"reason": "refresh_expired"},
        )
        await session.commit()
        raise AuthenticationError("Refresh token has expired.")
    if not user_session.user.is_active:
        await record_audit_event(
            session,
            action="auth.refresh",
            entity_type="session",
            entity_id=str(user_session.id),
            organization_id=user_session.active_organization_id,
            actor_user_id=user_session.user_id,
            outcome="denied",
            ip_address=ip_address,
            metadata={"reason": "account_disabled"},
        )
        await session.commit()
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
