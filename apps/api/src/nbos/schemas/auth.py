"""Authentication, session, and user profile Pydantic schemas."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=160)
    password: str = Field(min_length=10, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    refresh_token: str | None = None


class MembershipSummary(BaseModel):
    membership_id: uuid.UUID
    organization_id: uuid.UUID
    organization_name: str
    organization_slug: str
    role_slug: str
    role_name: str
    permissions: list[str]
    enabled_modules: list[str]


class UserRead(BaseModel):
    id: uuid.UUID
    email: EmailStr
    full_name: str
    is_active: bool
    created_at: datetime
    preferences: dict[str, Any] = Field(default_factory=dict)


class UserProfileUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    preferences: dict[str, Any] | None = None


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=10, max_length=128)


class UserSessionRead(BaseModel):
    id: uuid.UUID
    user_agent: str
    ip_address: str
    active_organization_id: uuid.UUID | None
    last_used_at: datetime
    expires_at: datetime
    created_at: datetime
    is_current: bool = False


class AuthSessionResponse(BaseModel):
    user: UserRead
    active_organization_id: uuid.UUID | None
    memberships: list[MembershipSummary]
    access_token: str
    refresh_token: str | None = None
    token_type: str = "bearer"  # noqa: S105


class AuthMeResponse(BaseModel):
    user: UserRead
    active_organization_id: uuid.UUID | None
    memberships: list[MembershipSummary]
