"""Organization, membership, invitation, role, and permission Pydantic schemas."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, EmailStr, Field


class OrganizationCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    slug: str = Field(min_length=2, max_length=80, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    industry: str = Field(default="General", min_length=2, max_length=80)
    timezone: str = Field(default="UTC", min_length=2, max_length=64)
    currency: str = Field(default="USD", min_length=3, max_length=3, pattern=r"^[A-Z]{3}$")
    enabled_modules: list[str] | None = None


class OrganizationUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    industry: str | None = Field(default=None, min_length=2, max_length=80)
    timezone: str | None = Field(default=None, min_length=2, max_length=64)
    currency: str | None = Field(default=None, min_length=3, max_length=3, pattern=r"^[A-Z]{3}$")


class OrganizationRead(BaseModel):
    id: uuid.UUID
    name: str
    slug: str
    industry: str
    timezone: str
    currency: str
    status: str
    created_at: datetime
    updated_at: datetime


class PermissionRead(BaseModel):
    code: str
    module_code: str
    description: str


class RoleRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    slug: str
    name: str
    description: str
    is_system: bool
    permissions: list[str]


class RoleCreate(BaseModel):
    slug: str = Field(min_length=2, max_length=64, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    name: str = Field(min_length=2, max_length=100)
    description: str = Field(default="", max_length=255)
    permissions: list[str] = Field(min_length=1)


class RoleTemplateRead(BaseModel):
    slug: str
    name: str
    description: str
    permissions: list[str]


class RoleFromTemplateCreate(BaseModel):
    template_slug: str = Field(min_length=2, max_length=64)
    slug: str | None = Field(
        default=None, min_length=2, max_length=64, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$"
    )
    name: str | None = Field(default=None, min_length=2, max_length=100)
    extra_permissions: list[str] = Field(default_factory=list)
    excluded_permissions: list[str] = Field(default_factory=list)


class RoleUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=255)
    permissions: list[str] | None = Field(default=None, min_length=1)


class MemberRead(BaseModel):
    membership_id: uuid.UUID
    user_id: uuid.UUID
    email: EmailStr
    full_name: str
    role_id: uuid.UUID
    role_slug: str
    role_name: str
    status: str
    joined_at: datetime


class MemberUpdate(BaseModel):
    role_id: uuid.UUID | None = None
    status: str | None = Field(default=None, pattern=r"^(active|suspended)$")


class InvitationCreate(BaseModel):
    email: EmailStr
    role_id: uuid.UUID


class InvitationRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    email: EmailStr
    role_id: uuid.UUID
    role_name: str
    status: str
    expires_at: datetime
    created_at: datetime
    invitation_token: str | None = None


class InvitationAcceptRequest(BaseModel):
    token: str = Field(min_length=16)
