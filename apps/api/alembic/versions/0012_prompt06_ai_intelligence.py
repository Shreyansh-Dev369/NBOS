"""NBOS Prompt 06 AI intelligence layer tables: models, versions, agents, MCP, workflows.

Revision ID: 0012_prompt06_ai_intelligence
Revises: 0011_project_task_v1_workflows
Create Date: 2026-12-18
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0012_prompt06_ai_intelligence"
down_revision: str | Sequence[str] | None = "0011_project_task_v1_workflows"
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
        "ai_knowledge_versions",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("organization_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("source_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("content_sha256", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("chunk_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("embedding_provider", sa.String(length=48), nullable=False, server_default=""),
        sa.Column("embedding_model", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("embedding_dim", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="registered"),
        sa.Column("notes", sa.String(length=300), nullable=False, server_default=""),
        sa.Column("created_by_user_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["source_id"], ["ai_knowledge_sources.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.UniqueConstraint("source_id", "version", name="uq_ai_knowledge_ver_source"),
    )
    op.create_index("ix_ai_knowledge_versions_organization_id", "ai_knowledge_versions", ["organization_id"])
    op.create_index("ix_ai_knowledge_versions_source_id", "ai_knowledge_versions", ["source_id"])
    op.create_index("ix_ai_knowledge_ver_org_source", "ai_knowledge_versions", ["organization_id", "source_id"])

    op.create_table(
        "ai_model_configs",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("organization_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("provider", sa.String(length=48), nullable=False),
        sa.Column("model_id", sa.String(length=120), nullable=False),
        sa.Column("capability", sa.String(length=24), nullable=False, server_default="chat"),
        sa.Column("display_name", sa.String(length=140), nullable=False),
        sa.Column("context_window", sa.Integer(), nullable=True),
        sa.Column("supports_streaming", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("supports_tools", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("embedding_dim", sa.Integer(), nullable=True),
        sa.Column("input_cost_per_1m", sa.Numeric(precision=12, scale=6), nullable=True),
        sa.Column("output_cost_per_1m", sa.Numeric(precision=12, scale=6), nullable=True),
        sa.Column("cost_known", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("notes", sa.String(length=300), nullable=False, server_default=""),
        sa.Column("updated_by_user_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["updated_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.UniqueConstraint(
            "organization_id",
            "provider",
            "model_id",
            "capability",
            name="uq_ai_model_org_prov_id_cap",
        ),
    )
    op.create_index("ix_ai_model_configs_organization_id", "ai_model_configs", ["organization_id"])

    op.create_table(
        "ai_agent_runs",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("organization_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("actor_user_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("agent_code", sa.String(length=64), nullable=False),
        sa.Column("goal", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="running"),
        sa.Column("summary", sa.Text(), nullable=False, server_default=""),
        sa.Column("steps_json", json_col, nullable=False),
        sa.Column("citations_json", json_col, nullable=False),
        sa.Column("proposed_action_ids_json", json_col, nullable=False),
        sa.Column("tool_calls_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("provider", sa.String(length=48), nullable=False, server_default=""),
        sa.Column("model", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("input_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("output_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("total_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("latency_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("error_message", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="SET NULL"),
    )
    op.create_index("ix_ai_agent_runs_organization_id", "ai_agent_runs", ["organization_id"])
    op.create_index("ix_ai_agent_runs_actor_user_id", "ai_agent_runs", ["actor_user_id"])
    op.create_index("ix_ai_agent_runs_org_created", "ai_agent_runs", ["organization_id", "created_at"])
    op.create_index("ix_ai_agent_runs_org_code", "ai_agent_runs", ["organization_id", "agent_code"])

    op.create_table(
        "mcp_servers",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("organization_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=140), nullable=False),
        sa.Column("slug", sa.String(length=80), nullable=False),
        sa.Column("transport", sa.String(length=32), nullable=False, server_default="streamable_http"),
        sa.Column("endpoint_url", sa.String(length=1024), nullable=False, server_default=""),
        sa.Column("stdio_command", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("stdio_args_json", json_col, nullable=False),
        sa.Column("auth_type", sa.String(length=32), nullable=False, server_default="none"),
        sa.Column("auth_header_name", sa.String(length=80), nullable=False, server_default="Authorization"),
        sa.Column("encrypted_auth_secret", sa.Text(), nullable=False, server_default=""),
        sa.Column("allow_private_network", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="configured"),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("server_capabilities_json", json_col, nullable=False),
        sa.Column("last_connected_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_by_user_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.UniqueConstraint("organization_id", "slug", name="uq_mcp_server_org_slug"),
    )
    op.create_index("ix_mcp_servers_organization_id", "mcp_servers", ["organization_id"])

    op.create_table(
        "mcp_tools",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("organization_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("server_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("tool_name", sa.String(length=140), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("input_schema_json", json_col, nullable=False),
        sa.Column("required_permission", sa.String(length=80), nullable=False, server_default="integrations.manage"),
        sa.Column("risk_level", sa.String(length=32), nullable=False, server_default="sensitive_write"),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["server_id"], ["mcp_servers.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("server_id", "tool_name", name="uq_mcp_tool_server_name"),
    )
    op.create_index("ix_mcp_tools_organization_id", "mcp_tools", ["organization_id"])
    op.create_index("ix_mcp_tools_server_id", "mcp_tools", ["server_id"])
    op.create_index("ix_mcp_tools_org_enabled", "mcp_tools", ["organization_id", "is_enabled"])

    op.create_table(
        "ai_workflows",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("organization_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("trigger_event", sa.String(length=80), nullable=False),
        sa.Column("conditions_json", json_col, nullable=False),
        sa.Column("actions_json", json_col, nullable=False),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("retry_limit", sa.Integer(), nullable=False, server_default="2"),
        sa.Column("created_by_user_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
    )
    op.create_index("ix_ai_workflows_organization_id", "ai_workflows", ["organization_id"])
    op.create_index(
        "ix_ai_wf_org_trigger",
        "ai_workflows",
        ["organization_id", "trigger_event", "is_enabled"],
    )

    op.create_table(
        "ai_workflow_runs",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("organization_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("workflow_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("event_type", sa.String(length=80), nullable=False),
        sa.Column("event_id", sa.String(length=120), nullable=False),
        sa.Column("idempotency_key", sa.String(length=160), nullable=False),
        sa.Column("trigger_payload_json", json_col, nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="succeeded"),
        sa.Column("attempt_count", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("action_results_json", json_col, nullable=False),
        sa.Column("error_message", sa.Text(), nullable=False, server_default=""),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["workflow_id"], ["ai_workflows.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("workflow_id", "idempotency_key", name="uq_ai_wf_run_idem"),
    )
    op.create_index("ix_ai_workflow_runs_organization_id", "ai_workflow_runs", ["organization_id"])
    op.create_index("ix_ai_workflow_runs_workflow_id", "ai_workflow_runs", ["workflow_id"])
    op.create_index("ix_ai_wf_runs_org_started", "ai_workflow_runs", ["organization_id", "started_at"])

    with op.batch_alter_table("ai_knowledge_sources") as batch_op:
        batch_op.add_column(sa.Column("source_url", sa.String(length=1024), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("sync_entity_type", sa.String(length=48), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("sync_entity_id", sa.Uuid(as_uuid=True), nullable=True))

    with op.batch_alter_table("ai_action_proposals") as batch_op:
        batch_op.add_column(
            sa.Column("risk_level", sa.String(length=32), nullable=False, server_default="sensitive_write")
        )
        batch_op.add_column(sa.Column("target_entity_type", sa.String(length=48), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("target_entity_id", sa.String(length=80), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("reason", sa.Text(), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("agent_run_id", sa.Uuid(as_uuid=True), nullable=True))
        batch_op.add_column(sa.Column("workflow_run_id", sa.Uuid(as_uuid=True), nullable=True))
        batch_op.create_foreign_key(
            "fk_ai_actions_agent_run_id",
            "ai_agent_runs",
            ["agent_run_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_foreign_key(
            "fk_ai_actions_workflow_run_id",
            "ai_workflow_runs",
            ["workflow_run_id"],
            ["id"],
            ondelete="SET NULL",
        )

    with op.batch_alter_table("ai_execution_records") as batch_op:
        batch_op.add_column(sa.Column("cost_known", sa.Boolean(), nullable=False, server_default=sa.text("false")))
        batch_op.add_column(sa.Column("correlation_id", sa.String(length=64), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("agent_code", sa.String(length=64), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("workflow_run_id", sa.Uuid(as_uuid=True), nullable=True))
        batch_op.create_foreign_key(
            "fk_ai_exec_workflow_run_id",
            "ai_workflow_runs",
            ["workflow_run_id"],
            ["id"],
            ondelete="SET NULL",
        )

    if bind.dialect.name == "postgresql":
        op.execute(
            """
            INSERT INTO permissions (id, code, module_code, description)
            VALUES
              ('11111111-1111-4111-8111-000000000601', 'ai.manage', 'ai_assistant', 'Configure AI models, specialist agents, and tenant quota policies.'),
              ('11111111-1111-4111-8111-000000000602', 'ai.workflows.read', 'ai_assistant', 'View automated business workflows and execution runs.'),
              ('11111111-1111-4111-8111-000000000603', 'ai.workflows.manage', 'ai_assistant', 'Create, toggle, and run automated business workflows.')
            ON CONFLICT (code) DO NOTHING;
            """
        )
        op.execute(
            """
            INSERT INTO role_permissions (role_id, permission_id)
            SELECT r.id, p.id
            FROM roles r
            CROSS JOIN permissions p
            WHERE (r.is_system = true AND r.slug IN ('owner', 'admin') AND p.code IN ('ai.manage', 'ai.workflows.read', 'ai.workflows.manage'))
               OR (r.is_system = true AND r.slug = 'manager' AND p.code IN ('ai.workflows.read', 'ai.workflows.manage'))
            ON CONFLICT DO NOTHING;
            """
        )


def downgrade() -> None:
    with op.batch_alter_table("ai_execution_records") as batch_op:
        batch_op.drop_constraint("fk_ai_exec_workflow_run_id", type_="foreignkey")
        batch_op.drop_column("workflow_run_id")
        batch_op.drop_column("agent_code")
        batch_op.drop_column("correlation_id")
        batch_op.drop_column("cost_known")

    with op.batch_alter_table("ai_action_proposals") as batch_op:
        batch_op.drop_constraint("fk_ai_actions_workflow_run_id", type_="foreignkey")
        batch_op.drop_constraint("fk_ai_actions_agent_run_id", type_="foreignkey")
        batch_op.drop_column("workflow_run_id")
        batch_op.drop_column("agent_run_id")
        batch_op.drop_column("reason")
        batch_op.drop_column("target_entity_id")
        batch_op.drop_column("target_entity_type")
        batch_op.drop_column("risk_level")

    with op.batch_alter_table("ai_knowledge_sources") as batch_op:
        batch_op.drop_column("sync_entity_id")
        batch_op.drop_column("sync_entity_type")
        batch_op.drop_column("source_url")

    op.drop_table("ai_workflow_runs")
    op.drop_table("ai_workflows")
    op.drop_table("mcp_tools")
    op.drop_table("mcp_servers")
    op.drop_table("ai_agent_runs")
    op.drop_table("ai_model_configs")
    op.drop_table("ai_knowledge_versions")
