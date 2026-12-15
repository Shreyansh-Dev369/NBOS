"""AI RAG collections, flexible pgvector chunks, and persisted conversations.

Revision ID: 0007_ai_rag_and_assistant
Revises: 0006_projects
Create Date: 2026-12-15
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0007_ai_rag_and_assistant"
down_revision: str | Sequence[str] | None = "0006_projects"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _json_type() -> sa.JSON:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        return postgresql.JSONB(astext_type=sa.Text())
    return sa.JSON()


def upgrade() -> None:
    json_col = _json_type()
    bind = op.get_bind()

    op.create_table(
        "ai_knowledge_collections",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("organization_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(140), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("required_permission", sa.String(80), nullable=False, server_default="ai.use"),
        sa.Column("created_by_user_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.UniqueConstraint("organization_id", "name", name="uq_ai_collection_org_name"),
    )
    op.create_index(
        "ix_ai_knowledge_collections_organization_id",
        "ai_knowledge_collections",
        ["organization_id"],
    )

    op.add_column("ai_knowledge_sources", sa.Column("collection_id", sa.Uuid(as_uuid=True), nullable=True))
    op.add_column(
        "ai_knowledge_sources",
        sa.Column("filename", sa.String(255), nullable=False, server_default=""),
    )
    op.add_column(
        "ai_knowledge_sources",
        sa.Column("mime_type", sa.String(120), nullable=False, server_default=""),
    )
    op.add_column(
        "ai_knowledge_sources",
        sa.Column("file_size_bytes", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "ai_knowledge_sources",
        sa.Column("content_sha256", sa.String(64), nullable=False, server_default=""),
    )
    op.add_column(
        "ai_knowledge_sources",
        sa.Column("extracted_text", sa.Text(), nullable=False, server_default=""),
    )
    op.add_column(
        "ai_knowledge_sources",
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
    )
    op.add_column(
        "ai_knowledge_sources",
        sa.Column("error_message", sa.Text(), nullable=False, server_default=""),
    )
    op.add_column(
        "ai_knowledge_sources",
        sa.Column("embedding_provider", sa.String(48), nullable=False, server_default=""),
    )
    op.add_column(
        "ai_knowledge_sources",
        sa.Column("embedding_model", sa.String(120), nullable=False, server_default=""),
    )
    op.add_column(
        "ai_knowledge_sources",
        sa.Column("embedding_dim", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "ai_knowledge_sources",
        sa.Column("indexed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_ai_sources_collection",
        "ai_knowledge_sources",
        "ai_knowledge_collections",
        ["collection_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_ai_knowledge_sources_collection_id", "ai_knowledge_sources", ["collection_id"])

    op.add_column(
        "ai_knowledge_chunks",
        sa.Column("heading", sa.String(255), nullable=False, server_default=""),
    )
    op.add_column(
        "ai_knowledge_chunks",
        sa.Column("page_number", sa.Integer(), nullable=True),
    )
    op.add_column(
        "ai_knowledge_chunks",
        sa.Column("token_estimate", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "ai_knowledge_chunks",
        sa.Column("embedding_provider", sa.String(48), nullable=False, server_default=""),
    )
    op.add_column(
        "ai_knowledge_chunks",
        sa.Column("embedding_model", sa.String(120), nullable=False, server_default=""),
    )
    op.add_column(
        "ai_knowledge_chunks",
        sa.Column("embedding_dim", sa.Integer(), nullable=False, server_default="0"),
    )
    if bind.dialect.name == "postgresql":
        # Replace fixed vector(1536) with dimensionless vector to support any model (768/1536/3072)
        op.execute("ALTER TABLE ai_knowledge_chunks ALTER COLUMN embedding TYPE vector USING embedding::vector")

    op.create_table(
        "ai_conversations",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("organization_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("user_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(200), nullable=False, server_default="New conversation"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
    )
    op.create_index("ix_ai_conversations_organization_id", "ai_conversations", ["organization_id"])
    op.create_index("ix_ai_conversations_user_id", "ai_conversations", ["user_id"])
    op.create_index(
        "ix_ai_conv_org_user",
        "ai_conversations",
        ["organization_id", "user_id", "updated_at"],
    )

    op.create_table(
        "ai_messages",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("organization_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("conversation_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("role", sa.String(24), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("citations_json", json_col, nullable=False),
        sa.Column("tool_calls_json", json_col, nullable=False),
        sa.Column("proposed_action_ids_json", json_col, nullable=False),
        sa.Column("provider", sa.String(48), nullable=False, server_default=""),
        sa.Column("model", sa.String(120), nullable=False, server_default=""),
        sa.Column("input_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("output_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("latency_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["conversation_id"], ["ai_conversations.id"], ondelete="CASCADE"),
    )
    op.create_index("ix_ai_messages_organization_id", "ai_messages", ["organization_id"])
    op.create_index("ix_ai_messages_conversation_id", "ai_messages", ["conversation_id"])
    op.create_index("ix_ai_messages_conv_created", "ai_messages", ["conversation_id", "created_at"])


def downgrade() -> None:
    op.drop_table("ai_messages")
    op.drop_table("ai_conversations")
    for col in (
        "embedding_dim",
        "embedding_model",
        "embedding_provider",
        "token_estimate",
        "page_number",
        "heading",
    ):
        op.drop_column("ai_knowledge_chunks", col)
    op.drop_index("ix_ai_knowledge_sources_collection_id", table_name="ai_knowledge_sources")
    op.drop_constraint("fk_ai_sources_collection", "ai_knowledge_sources", type_="foreignkey")
    for col in (
        "indexed_at",
        "embedding_dim",
        "embedding_model",
        "embedding_provider",
        "error_message",
        "version",
        "extracted_text",
        "content_sha256",
        "file_size_bytes",
        "mime_type",
        "filename",
        "collection_id",
    ):
        op.drop_column("ai_knowledge_sources", col)
    op.drop_table("ai_knowledge_collections")
