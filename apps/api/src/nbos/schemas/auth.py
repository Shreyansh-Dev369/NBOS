"""Authentication, session, and user profile Pydantic schemas."""

from __future__ import annotations

import uuid
from datetime import datetime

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
