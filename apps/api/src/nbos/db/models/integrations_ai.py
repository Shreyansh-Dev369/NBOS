"""Integration configuration and AI knowledge / execution foundation ORM models."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column

from nbos.db.base import (
    Base,
    JSONBCompat,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    VectorCompat,
    utc_now,
)


class IntegrationConfig(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "integration_configs"
    __table_args__ = (
        UniqueConstraint("organization_id", "provider_code", name="uq_integration_org_provider"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    provider_code: Mapped[str] = mapped_column(String(64), nullable=False)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="disconnected", nullable=False)
    config_public_json: Mapped[dict[str, Any]] = mapped_column(
        JSONBCompat, default=dict, nullable=False
    )
    secret_reference: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    last_checked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class AIKnowledgeSource(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "ai_knowledge_sources"
    __table_args__ = (
        Index("ix_ai_sources_org_status", "organization_id", "status"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    source_type: Mapped[str] = mapped_column(String(48), default="document", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="registered", nullable=False)
    required_permission: Mapped[str] = mapped_column(
        String(80), default="ai.use", nullable=False
    )
    chunk_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    metadata_json: Mapped[dict[str, Any]] = mapped_column(
        JSONBCompat, default=dict, nullable=False
    )


class AIKnowledgeChunk(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "ai_knowledge_chunks"
    __table_args__ = (
        Index("ix_ai_chunks_org_source", "organization_id", "source_id"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    source_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("ai_knowledge_sources.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    embedding: Mapped[list[float] | None] = mapped_column(
        VectorCompat(1536), nullable=True
    )
    metadata_json: Mapped[dict[str, Any]] = mapped_column(
        JSONBCompat, default=dict, nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class AIExecutionRecord(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "ai_execution_records"
    __table_args__ = (
        Index("ix_ai_exec_org_created", "organization_id", "created_at"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    provider: Mapped[str] = mapped_column(String(48), nullable=False)
    model: Mapped[str] = mapped_column(String(100), nullable=False)
    action_type: Mapped[str] = mapped_column(String(64), nullable=False)
    prompt_summary: Mapped[str] = mapped_column(String(300), default="", nullable=False)
    approval_status: Mapped[str] = mapped_column(
        String(32), default="not_required", nullable=False
    )
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(
        JSONBCompat, default=dict, nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
