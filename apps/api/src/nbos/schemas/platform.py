"""Module configuration, audit, notification, integration, and business record schemas."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class ModuleRead(BaseModel):
    code: str
    name: str
    summary: str
    depends_on: list[str]
    enabled: bool
    status_label: str
    sort_order: int
    config_json: dict[str, Any]


class ModuleConfigureRequest(BaseModel):
    enabled: bool
    config_json: dict[str, Any] | None = None


class AuditEventRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID | None
    actor_user_id: uuid.UUID | None
    action: str
    entity_type: str
    entity_id: str
    outcome: str
    request_id: str
    ip_address: str
    metadata_json: dict[str, Any]
    created_at: datetime


class NotificationRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    category: str
    title: str
    body: str
    action_url: str
    read_at: datetime | None
    created_at: datetime


class BusinessRecordCreate(BaseModel):
    module_code: str = Field(min_length=2, max_length=48)
    record_type: str = Field(min_length=2, max_length=64)
    title: str = Field(min_length=2, max_length=200)
    status: str = Field(default="open", min_length=2, max_length=32)
    data_json: dict[str, Any] = Field(default_factory=dict)


class BusinessRecordUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    status: str | None = Field(default=None, min_length=2, max_length=32)
    data_json: dict[str, Any] | None = None


class BusinessRecordRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    module_code: str
    record_type: str
    title: str
    status: str
    owner_user_id: uuid.UUID | None
    created_by_user_id: uuid.UUID | None
    data_json: dict[str, Any]
    created_at: datetime
    updated_at: datetime


class IntegrationRead(BaseModel):
    provider_code: str
    display_name: str
    status: str
    config_public_json: dict[str, Any]
    last_checked_at: datetime | None
