"""AI provider readiness, knowledge source, and execution record schemas."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class AIProviderStatusRead(BaseModel):
    configured: bool
    llm_provider: str
    llm_model: str
    embedding_configured: bool
    embedding_provider: str
    embedding_model: str
    message: str


class AIKnowledgeSourceCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    source_type: str = Field(default="document", min_length=2, max_length=48)
    required_permission: str = Field(default="ai.use", min_length=2, max_length=80)
    metadata_json: dict[str, Any] = Field(default_factory=dict)


class AIKnowledgeSourceRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    title: str
    source_type: str
    status: str
    required_permission: str
    chunk_count: int
    metadata_json: dict[str, Any]
    created_at: datetime


class AIExecutionRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    actor_user_id: uuid.UUID | None
    provider: str
    model: str
    action_type: str
    prompt_summary: str
    approval_status: str
    status: str
    latency_ms: int
    created_at: datetime
