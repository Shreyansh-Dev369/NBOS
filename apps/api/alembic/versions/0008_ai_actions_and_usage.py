"""AI controlled action proposals, tenant usage telemetry, and quota policies.

Revision ID: 0008_ai_actions_and_usage
Revises: 0007_ai_rag_and_assistant
Create Date: 2026-12-15
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0008_ai_actions_and_usage"
down_revision: str | Sequence[str] | None = "0007_ai_rag_and_assistant"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _json_type() -> sa.JSON:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        return postgresql.JSONB(astext_type=sa.Text())
    return sa.JSON()


def upgrade() -> None:
    json_col = _json_type()

    op.create_table(
        "ai_action_proposals",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("organization_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("conversation_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("proposed_by_user_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("approved_by_user_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("action_type", sa.String(64), nullable=False),
        sa.Column("required_permission", sa.String(80), nullable=False),
        sa.Column("preview_summary", sa.String(300), nullable=False),
        sa.Column("arguments_json", json_col, nullable=False),
        sa.Column("payload_sha256", sa.String(64), nullable=False),
        sa.Column("idempotency_key", sa.String(80), nullable=False),
        sa.Column("status", sa.String(32), nullable=False, server_default="pending"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("executed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("execution_result_json", json_col, nullable=False),
        sa.Column("error_message", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["conversation_id"], ["ai_conversations.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["proposed_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["approved_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.UniqueConstraint("organization_id", "idempotency_key", name="uq_ai_action_org_idem"),
    )
    op.create_index("ix_ai_action_proposals_organization_id", "ai_action_proposals", ["organization_id"])
    op.create_index(
        "ix_ai_actions_org_status",
        "ai_action_proposals",
        ["organization_id", "status", "created_at"],
    )

    op.create_table(
        "ai_tenant_policies",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("organization_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("daily_request_limit", sa.Integer(), nullable=True),
        sa.Column("monthly_token_limit", sa.Integer(), nullable=True),
        sa.Column("updated_by_user_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["updated_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.UniqueConstraint("organization_id", name="uq_ai_policy_org"),
    )
    op.create_index("ix_ai_tenant_policies_organization_id", "ai_tenant_policies", ["organization_id"])

    op.add_column(
        "ai_execution_records",
        sa.Column("request_type", sa.String(48), nullable=False, server_default="chat"),
    )
    op.add_column(
        "ai_execution_records",
        sa.Column("input_tokens", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "ai_execution_records",
        sa.Column("output_tokens", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "ai_execution_records",
        sa.Column("total_tokens", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "ai_execution_records",
        sa.Column(
            "estimated_cost_usd",
            sa.Numeric(12, 6),
            nullable=False,
            server_default="0.000000",
        ),
    )
    op.add_column(
        "ai_execution_records",
        sa.Column("error_code", sa.String(64), nullable=False, server_default=""),
    )


def downgrade() -> None:
    for col in (
        "error_code",
        "estimated_cost_usd",
        "total_tokens",
        "output_tokens",
        "input_tokens",
        "request_type",
    ):
        op.drop_column("ai_execution_records", col)
    op.drop_table("ai_tenant_policies")
    op.drop_table("ai_action_proposals")
