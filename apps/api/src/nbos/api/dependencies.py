"""Authentication, CSRF protection, tenant context resolution, and RBAC dependencies."""

from __future__ import annotations

import hmac
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime

from fastapi import Depends, Path, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.config import Settings, get_settings
from nbos.core.errors import (
    AuthenticationError,
    AuthorizationError,
    ModuleDisabledError,
)
from nbos.core.logging import actor_id_var, tenant_id_var
from nbos.core.rate_limit import rate_limiter
from nbos.core.security import decode_access_token
from nbos.db.models import (
    Membership,
    OrganizationModule,
    Role,
    RolePermission,
    User,
    UserSession,
)
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.services.audit_service import record_audit_event

ACCESS_COOKIE_NAME = "nbos_access_token"
REFRESH_COOKIE_NAME = "nbos_refresh_token"
CSRF_COOKIE_NAME = "nbos_csrf_token"


@dataclass(frozen=True)
class AuthenticatedPrincipal:
    user: User
    session_id: uuid.UUID
    active_organization_id: uuid.UUID | None
    auth_scheme: str  # "bearer" | "cookie"


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def get_client_ip(request: Request, settings: Settings | None = None) -> str:
    resolved = settings or get_settings()
    if resolved.trust_proxy_headers:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[0].strip()[:64]
    return (request.client.host if request.client else "unknown")[:64]


def verify_cookie_csrf(request: Request, settings: Settings) -> None:
    """Enforce origin and double-submit CSRF checks for cookie-authenticated mutations."""
    origin = request.headers.get("origin")
    if origin and origin not in settings.cors_origins:
        raise AuthorizationError("Cross-origin request rejected by CSRF policy.")
    csrf_cookie = request.cookies.get(CSRF_COOKIE_NAME, "")
    csrf_header = request.headers.get("x-nbos-csrf", "")
    if not csrf_cookie or not csrf_header or not hmac.compare_digest(
        csrf_cookie, csrf_header
    ):
        raise AuthorizationError("Invalid or missing CSRF token.")


def enforce_api_rate_limit(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> None:
    if not settings.rate_limit_enabled:
        return
    ip = get_client_ip(request, settings)
    rate_limiter.check(
        key=f"api:{ip}",
        limit=settings.rate_limit_api_per_minute,
        window_seconds=60,
    )


def enforce_login_rate_limit(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> None:
    if not settings.rate_limit_enabled:
        return
    ip = get_client_ip(request, settings)
    rate_limiter.check(
        key=f"login:{ip}",
        limit=settings.rate_limit_login_per_minute,
        window_seconds=60,
    )


async def get_current_principal(
    request: Request,
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> AuthenticatedPrincipal:
    auth_header = request.headers.get("authorization", "")
    token = ""
    scheme = "bearer"
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
        scheme = "bearer"
    elif cookie_token := request.cookies.get(ACCESS_COOKIE_NAME):
        token = cookie_token
        scheme = "cookie"

    if not token:
        raise AuthenticationError("Authentication credentials were not provided.")

    if scheme == "cookie" and request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        verify_cookie_csrf(request, settings)

    payload = decode_access_token(token, settings)
    user_id = uuid.UUID(str(payload["sub"]))
    session_id = uuid.UUID(str(payload["sid"]))

    user_session = (
        await session.execute(
            select(UserSession)
            .where(UserSession.id == session_id, UserSession.user_id == user_id)
            .options(selectinload(UserSession.user))
        )
    ).scalar_one_or_none()

    if user_session is None or user_session.revoked_at is not None:
        raise AuthenticationError("Session is no longer valid.")
    if _as_utc(user_session.expires_at) <= datetime.now(UTC):
        raise AuthenticationError("Session has expired.")
    if not user_session.user.is_active:
        raise AuthenticationError("User account is inactive.")

    actor_id_var.set(str(user_id))
    return AuthenticatedPrincipal(
        user=user_session.user,
        session_id=user_session.id,
        active_organization_id=user_session.active_organization_id,
        auth_scheme=scheme,
    )


async def get_tenant_context(
    request: Request,
    org_id: uuid.UUID = Path(...),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    session: AsyncSession = Depends(get_db_session),
) -> TenantContext:
    """Resolve and strictly verify the caller's server-side tenant membership and RBAC role."""
    stmt = (
        select(Membership)
        .where(
            Membership.organization_id == org_id,
            Membership.user_id == principal.user.id,
            Membership.status == "active",
        )
        .options(
            selectinload(Membership.organization),
            selectinload(Membership.role)
            .selectinload(Role.role_permissions)
            .selectinload(RolePermission.permission),
        )
    )
    membership = (await session.execute(stmt)).scalar_one_or_none()
    if membership is None or membership.organization.status != "active":
        await record_audit_event(
            session,
            action="tenant.access_denied",
            entity_type="organization",
            entity_id=str(org_id),
            organization_id=None,
            actor_user_id=principal.user.id,
            outcome="denied",
            ip_address=get_client_ip(request),
            metadata={"attempted_organization_id": str(org_id)},
        )
        await session.commit()
        raise AuthorizationError("You do not have access to this organization.")

    mod_rows = (
        await session.execute(
            select(OrganizationModule.module_code).where(
                OrganizationModule.organization_id == org_id,
                OrganizationModule.enabled.is_(True),
            )
        )
    ).scalars().all()

    permissions = frozenset(rp.permission.code for rp in membership.role.role_permissions)
    enabled_modules = frozenset(mod_rows)

    tenant_id_var.set(str(org_id))
    return TenantContext(
        organization_id=membership.organization_id,
        organization_slug=membership.organization.slug,
        organization_name=membership.organization.name,
        user_id=principal.user.id,
        membership_id=membership.id,
        role_id=membership.role_id,
        role_slug=membership.role.slug,
        permissions=permissions,
        enabled_modules=enabled_modules,
        organization_timezone=membership.organization.timezone or "UTC",
    )


def require_permission(permission_code: str) -> Callable[..., Awaitable[TenantContext]]:
    """Dependency enforcing a specific RBAC permission within the verified tenant."""

    async def _dependency(
        request: Request,
        tenant: TenantContext = Depends(get_tenant_context),
        session: AsyncSession = Depends(get_db_session),
    ) -> TenantContext:
        if permission_code not in tenant.permissions:
            await record_audit_event(
                session,
                action="rbac.permission_denied",
                entity_type="permission",
                entity_id=permission_code,
                organization_id=tenant.organization_id,
                actor_user_id=tenant.user_id,
                outcome="denied",
                ip_address=get_client_ip(request),
                metadata={"role_slug": tenant.role_slug, "required": permission_code},
            )
            await session.commit()
            raise AuthorizationError(
                f"Missing required permission '{permission_code}'."
            )
        return tenant

    return _dependency


def require_module(module_code: str) -> Callable[..., Awaitable[TenantContext]]:
    """Dependency enforcing that `module_code` is enabled for the current tenant."""

    async def _dependency(
        tenant: TenantContext = Depends(get_tenant_context),
    ) -> TenantContext:
        if module_code not in tenant.enabled_modules:
            raise ModuleDisabledError(module_code)
        return tenant

    return _dependency


def require_module_and_permission(
    module_code: str, permission_code: str
) -> Callable[..., Awaitable[TenantContext]]:
    """Dependency enforcing both module enablement and RBAC permission for the tenant."""

    async def _dependency(
        request: Request,
        tenant: TenantContext = Depends(get_tenant_context),
        session: AsyncSession = Depends(get_db_session),
    ) -> TenantContext:
        if module_code not in tenant.enabled_modules:
            raise ModuleDisabledError(module_code)
        if permission_code not in tenant.permissions:
            await record_audit_event(
                session,
                action="rbac.permission_denied",
                entity_type="permission",
                entity_id=permission_code,
                organization_id=tenant.organization_id,
                actor_user_id=tenant.user_id,
                outcome="denied",
                ip_address=get_client_ip(request),
                metadata={
                    "role_slug": tenant.role_slug,
                    "required": permission_code,
                    "module_code": module_code,
                },
            )
            await session.commit()
            raise AuthorizationError(f"Missing required permission '{permission_code}'.")
        return tenant

    return _dependency
