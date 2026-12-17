"""Authentication endpoints: register, login, refresh, logout, and current session."""

from __future__ import annotations

import secrets
import uuid

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import (
    ACCESS_COOKIE_NAME,
    CSRF_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    AuthenticatedPrincipal,
    enforce_login_rate_limit,
    get_client_ip,
    get_current_principal,
)
from nbos.core.config import Settings, get_settings
from nbos.core.errors import AuthenticationError, AuthorizationError
from nbos.db.session import get_db_session
from nbos.schemas.auth import (
    AuthMeResponse,
    AuthSessionResponse,
    LoginRequest,
    PasswordChangeRequest,
    RefreshRequest,
    RegisterRequest,
    UserProfileUpdate,
    UserRead,
    UserSessionRead,
)
from nbos.services.auth_service import (
    build_user_memberships,
    change_user_password,
    list_user_sessions,
    login_user,
    logout_user_session,
    refresh_user_session,
    register_user,
    revoke_user_session,
    update_user_profile,
    user_to_schema,
)

router = APIRouter(prefix="/api/v1/auth", tags=["Authentication"])


def _set_auth_cookies(
    response: Response,
    *,
    access_token: str,
    refresh_token: str,
    settings: Settings,
) -> None:
    response.set_cookie(
        key=ACCESS_COOKIE_NAME,
        value=access_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=settings.jwt_access_ttl_minutes * 60,
        path="/",
    )
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=settings.jwt_refresh_ttl_days * 86400,
        path="/api/v1/auth",
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=secrets.token_urlsafe(24),
        httponly=False,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=settings.jwt_refresh_ttl_days * 86400,
        path="/",
    )


def _clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(ACCESS_COOKIE_NAME, path="/")
    response.delete_cookie(REFRESH_COOKIE_NAME, path="/api/v1/auth")
    response.delete_cookie(CSRF_COOKIE_NAME, path="/")


@router.post(
    "/register",
    response_model=AuthSessionResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(enforce_login_rate_limit)],
)
async def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> AuthSessionResponse:
    user, user_session, access_token, refresh_token, memberships = await register_user(
        session,
        email=payload.email,
        full_name=payload.full_name,
        password=payload.password,
        settings=settings,
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("user-agent", ""),
    )
    _set_auth_cookies(
        response,
        access_token=access_token,
        refresh_token=refresh_token,
        settings=settings,
    )
    return AuthSessionResponse(
        user=user_to_schema(user),
        active_organization_id=user_session.active_organization_id,
        memberships=memberships,
        access_token=access_token,
        refresh_token=refresh_token,
    )


@router.post(
    "/login",
    response_model=AuthSessionResponse,
    dependencies=[Depends(enforce_login_rate_limit)],
)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> AuthSessionResponse:
    user, user_session, access_token, refresh_token, memberships = await login_user(
        session,
        email=payload.email,
        password=payload.password,
        settings=settings,
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("user-agent", ""),
    )
    _set_auth_cookies(
        response,
        access_token=access_token,
        refresh_token=refresh_token,
        settings=settings,
    )
    return AuthSessionResponse(
        user=user_to_schema(user),
        active_organization_id=user_session.active_organization_id,
        memberships=memberships,
        access_token=access_token,
        refresh_token=refresh_token,
    )


@router.post("/refresh", response_model=AuthSessionResponse)
async def refresh(
    request: Request,
    response: Response,
    payload: RefreshRequest | None = None,
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> AuthSessionResponse:
    body_token = payload.refresh_token if payload else None
    cookie_token = request.cookies.get(REFRESH_COOKIE_NAME)
    token = body_token or cookie_token
    if not token:
        raise AuthenticationError("Refresh token was not provided.")

    if cookie_token and not body_token:
        origin = request.headers.get("origin")
        if origin and origin not in settings.cors_origins:
            raise AuthorizationError("Cross-origin refresh rejected by CSRF policy.")

    user, user_session, access_token, new_refresh_token, memberships = (
        await refresh_user_session(
            session,
            refresh_token=token,
            settings=settings,
            ip_address=get_client_ip(request),
        )
    )
    _set_auth_cookies(
        response,
        access_token=access_token,
        refresh_token=new_refresh_token,
        settings=settings,
    )
    return AuthSessionResponse(
        user=user_to_schema(user),
        active_organization_id=user_session.active_organization_id,
        memberships=memberships,
        access_token=access_token,
        refresh_token=new_refresh_token,
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    response: Response,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    session: AsyncSession = Depends(get_db_session),
) -> None:
    await logout_user_session(
        session,
        session_id=principal.session_id,
        user_id=principal.user.id,
        ip_address=get_client_ip(request),
    )
    _clear_auth_cookies(response)


@router.get("/me", response_model=AuthMeResponse)
async def me(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    session: AsyncSession = Depends(get_db_session),
) -> AuthMeResponse:
    memberships = await build_user_memberships(session, principal.user.id)
    return AuthMeResponse(
        user=user_to_schema(principal.user),
        active_organization_id=principal.active_organization_id,
        memberships=memberships,
    )


@router.patch("/me", response_model=UserRead)
async def update_me(
    payload: UserProfileUpdate,
    request: Request,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    session: AsyncSession = Depends(get_db_session),
) -> UserRead:
    updated = await update_user_profile(
        session,
        user=principal.user,
        full_name=payload.full_name,
        preferences=payload.preferences,
        active_organization_id=principal.active_organization_id,
        ip_address=get_client_ip(request),
    )
    return user_to_schema(updated)


@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password_endpoint(
    payload: PasswordChangeRequest,
    request: Request,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    session: AsyncSession = Depends(get_db_session),
) -> None:
    await change_user_password(
        session,
        user=principal.user,
        current_password=payload.current_password,
        new_password=payload.new_password,
        active_organization_id=principal.active_organization_id,
        ip_address=get_client_ip(request),
    )


@router.get("/sessions", response_model=list[UserSessionRead])
async def list_sessions_endpoint(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    session: AsyncSession = Depends(get_db_session),
) -> list[UserSessionRead]:
    rows = await list_user_sessions(session, user_id=principal.user.id)
    return [
        UserSessionRead(
            id=row.id,
            user_agent=row.user_agent,
            ip_address=row.ip_address,
            active_organization_id=row.active_organization_id,
            last_used_at=row.last_used_at,
            expires_at=row.expires_at,
            created_at=row.created_at,
            is_current=row.id == principal.session_id,
        )
        for row in rows
    ]


@router.post("/sessions/{session_id}/revoke", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_session_endpoint(
    session_id: uuid.UUID,
    request: Request,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    session: AsyncSession = Depends(get_db_session),
) -> None:
    await revoke_user_session(
        session,
        user_id=principal.user.id,
        target_session_id=session_id,
        active_organization_id=principal.active_organization_id,
        ip_address=get_client_ip(request),
    )
