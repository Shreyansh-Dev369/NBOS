"""Project & Task V1 operational workflows, subtasks, deal/sale links, and notification dedup.

Revision ID: 0011_project_task_v1_workflows
Revises: 0010_crm_erp_finance_v1_enhancements
Create Date: 2026-12-18
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0011_project_task_v1_workflows"
down_revision: str | Sequence[str] | None = "0010_crm_erp_finance_v1_enhancements"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("projects") as batch_op:
        batch_op.add_column(
            sa.Column(
                "priority",
                sa.String(length=16),
                nullable=False,
                server_default="medium",
            )
        )
        batch_op.add_column(sa.Column("source_deal_id", sa.Uuid(as_uuid=True), nullable=True))
        batch_op.add_column(sa.Column("erp_sale_id", sa.Uuid(as_uuid=True), nullable=True))
        batch_op.create_foreign_key(
            "fk_projects_source_deal_id",
            "crm_deals",
            ["source_deal_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_foreign_key(
            "fk_projects_erp_sale_id",
            "erp_sales_records",
            ["erp_sale_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_index("ix_projects_org_owner", ["organization_id", "owner_user_id"])
        batch_op.create_index("ix_projects_org_customer", ["organization_id", "customer_id"])
        batch_op.create_index("ix_projects_org_priority", ["organization_id", "priority"])
        batch_op.create_index("ix_projects_erp_sale_id", ["erp_sale_id"])
        batch_op.create_index(
            "uq_projects_org_source_deal",
            ["organization_id", "source_deal_id"],
            unique=True,
        )

    with op.batch_alter_table("project_milestones") as batch_op:
        batch_op.add_column(sa.Column("owner_user_id", sa.Uuid(as_uuid=True), nullable=True))
        batch_op.create_foreign_key(
            "fk_project_milestones_owner_user_id",
            "users",
            ["owner_user_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_index(
            "ix_project_milestones_org_due",
            ["organization_id", "due_date"],
        )

    with op.batch_alter_table("tasks") as batch_op:
        batch_op.add_column(sa.Column("parent_task_id", sa.Uuid(as_uuid=True), nullable=True))
        batch_op.add_column(sa.Column("start_date", sa.Date(), nullable=True))
        batch_op.add_column(
            sa.Column("estimated_hours", sa.Numeric(precision=6, scale=2), nullable=True)
        )
        batch_op.create_foreign_key(
            "fk_tasks_parent_task_id",
            "tasks",
            ["parent_task_id"],
            ["id"],
            ondelete="CASCADE",
        )
        batch_op.create_index("ix_tasks_parent_task_id", ["parent_task_id"])
        batch_op.create_index("ix_tasks_org_project", ["organization_id", "project_id"])

    with op.batch_alter_table("notifications") as batch_op:
        batch_op.add_column(sa.Column("dedup_key", sa.String(length=160), nullable=True))
        batch_op.create_index(
            "ix_notifications_dedup",
            ["organization_id", "recipient_user_id", "dedup_key"],
        )


def downgrade() -> None:
    with op.batch_alter_table("notifications") as batch_op:
        batch_op.drop_index("ix_notifications_dedup")
        batch_op.drop_column("dedup_key")

    with op.batch_alter_table("tasks") as batch_op:
        batch_op.drop_index("ix_tasks_org_project")
        batch_op.drop_index("ix_tasks_parent_task_id")
        batch_op.drop_constraint("fk_tasks_parent_task_id", type_="foreignkey")
        batch_op.drop_column("estimated_hours")
        batch_op.drop_column("start_date")
        batch_op.drop_column("parent_task_id")

    with op.batch_alter_table("project_milestones") as batch_op:
        batch_op.drop_index("ix_project_milestones_org_due")
        batch_op.drop_constraint("fk_project_milestones_owner_user_id", type_="foreignkey")
        batch_op.drop_column("owner_user_id")

    with op.batch_alter_table("projects") as batch_op:
        batch_op.drop_index("uq_projects_org_source_deal")
        batch_op.drop_index("ix_projects_erp_sale_id")
        batch_op.drop_index("ix_projects_org_priority")
        batch_op.drop_index("ix_projects_org_customer")
        batch_op.drop_index("ix_projects_org_owner")
        batch_op.drop_constraint("fk_projects_erp_sale_id", type_="foreignkey")
        batch_op.drop_constraint("fk_projects_source_deal_id", type_="foreignkey")
        batch_op.drop_column("erp_sale_id")
        batch_op.drop_column("source_deal_id")
        batch_op.drop_column("priority")
