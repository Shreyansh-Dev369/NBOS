"""Integration configuration, RAG Knowledge Base, AI Assistant, Usage, and Approval ORM models."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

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


class AIKnowledgeCollection(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "ai_knowledge_collections"
    __table_args__ = (
        UniqueConstraint("organization_id", "name", name="uq_ai_collection_org_name"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    required_permission: Mapped[str] = mapped_column(
        String(80), default="ai.use", nullable=False
    )
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    sources: Mapped[list[AIKnowledgeSource]] = relationship(back_populates="collection")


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
    collection_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("ai_knowledge_collections.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    source_type: Mapped[str] = mapped_column(String(48), default="document", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="registered", nullable=False)
    required_permission: Mapped[str] = mapped_column(
        String(80), default="ai.use", nullable=False
    )
    filename: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    mime_type: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    content_sha256: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    extracted_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    error_message: Mapped[str] = mapped_column(Text, default="", nullable=False)
    embedding_provider: Mapped[str] = mapped_column(String(48), default="", nullable=False)
    embedding_model: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    embedding_dim: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    indexed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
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

    collection: Mapped[AIKnowledgeCollection | None] = relationship(back_populates="sources")
    chunks: Mapped[list[AIKnowledgeChunk]] = relationship(
        back_populates="source",
        cascade="all, delete-orphan",
        order_by="AIKnowledgeChunk.chunk_index.asc()",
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
    heading: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    page_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    token_estimate: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    embedding: Mapped[list[float] | None] = mapped_column(
        VectorCompat(None), nullable=True
    )
    embedding_provider: Mapped[str] = mapped_column(String(48), default="", nullable=False)
    embedding_model: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    embedding_dim: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(
        JSONBCompat, default=dict, nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )

    source: Mapped[AIKnowledgeSource] = relationship(back_populates="chunks")


class AIConversation(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "ai_conversations"
    __table_args__ = (
        Index("ix_ai_conv_org_user", "organization_id", "user_id", "updated_at"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(200), default="New conversation", nullable=False)

    messages: Mapped[list[AIMessage]] = relationship(
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="AIMessage.created_at.asc()",
    )


class AIMessage(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "ai_messages"
    __table_args__ = (
        Index("ix_ai_messages_conv_created", "conversation_id", "created_at"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("ai_conversations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role: Mapped[str] = mapped_column(String(24), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    citations_json: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONBCompat, default=list, nullable=False
    )
    tool_calls_json: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONBCompat, default=list, nullable=False
    )
    proposed_action_ids_json: Mapped[list[str]] = mapped_column(
        JSONBCompat, default=list, nullable=False
    )
    provider: Mapped[str] = mapped_column(String(48), default="", nullable=False)
    model: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    input_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )

    conversation: Mapped[AIConversation] = relationship(back_populates="messages")


class AIActionProposal(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "ai_action_proposals"
    __table_args__ = (
        Index("ix_ai_actions_org_status", "organization_id", "status", "created_at"),
        UniqueConstraint("organization_id", "idempotency_key", name="uq_ai_action_org_idem"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    conversation_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("ai_conversations.id", ondelete="SET NULL"),
        nullable=True,
    )
    proposed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    approved_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    action_type: Mapped[str] = mapped_column(String(64), nullable=False)
    required_permission: Mapped[str] = mapped_column(String(80), nullable=False)
    preview_summary: Mapped[str] = mapped_column(String(300), nullable=False)
    arguments_json: Mapped[dict[str, Any]] = mapped_column(
        JSONBCompat, default=dict, nullable=False
    )
    payload_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(80), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    executed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    execution_result_json: Mapped[dict[str, Any]] = mapped_column(
        JSONBCompat, default=dict, nullable=False
    )
    error_message: Mapped[str] = mapped_column(Text, default="", nullable=False)


class AITenantPolicy(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "ai_tenant_policies"
    __table_args__ = (
        UniqueConstraint("organization_id", name="uq_ai_policy_org"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    daily_request_limit: Mapped[int | None] = mapped_column(Integer, nullable=True)
    monthly_token_limit: Mapped[int | None] = mapped_column(Integer, nullable=True)
    updated_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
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
    model: Mapped[str] = mapped_column(String(120), nullable=False)
    request_type: Mapped[str] = mapped_column(String(48), default="chat", nullable=False)
    action_type: Mapped[str] = mapped_column(String(64), nullable=False)
    prompt_summary: Mapped[str] = mapped_column(String(300), default="", nullable=False)
    approval_status: Mapped[str] = mapped_column(
        String(32), default="not_required", nullable=False
    )
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    input_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    estimated_cost_usd: Mapped[Decimal] = mapped_column(
        Numeric(12, 6), default=Decimal("0.000000"), nullable=False
    )
    error_code: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(
        JSONBCompat, default=dict, nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
