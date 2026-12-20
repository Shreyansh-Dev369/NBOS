"""NBOS V2 Marketing & Helpdesk schema.

Revision ID: 0018_v2_marketing_helpdesk
Revises: 0017_v2_procurement_supply_chain
Create Date: 2026-12-20
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0018_v2_marketing_helpdesk"
down_revision: str | Sequence[str] | None = "0017_v2_procurement_supply_chain"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _json_type() -> sa.types.TypeEngine[object]:
    return sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def upgrade() -> None:
    op.create_table(
        "marketing_campaigns",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("objective", sa.String(length=160), nullable=False, server_default=""),
        sa.Column("channel", sa.String(length=48), nullable=False, server_default="multi_channel"),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="draft"),
        sa.Column("start_date", sa.Date(), nullable=True),
        sa.Column("end_date", sa.Date(), nullable=True),
        sa.Column("budget_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("currency", sa.String(length=3), nullable=False, server_default="USD"),
        sa.Column("owner_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "code", name="uq_mkt_camp_org_code"),
    )
    op.create_index("ix_marketing_campaigns_organization_id", "marketing_campaigns", ["organization_id"])
    op.create_index("ix_mkt_camp_org_status", "marketing_campaigns", ["organization_id", "status"])

    with op.batch_alter_table("crm_leads") as batch_op:
        batch_op.add_column(sa.Column("source_campaign_id", sa.Uuid(), nullable=True))
        batch_op.create_index("ix_crm_leads_source_campaign_id", ["source_campaign_id"])
        batch_op.create_foreign_key(
            "fk_crm_leads_campaign",
            "marketing_campaigns",
            ["source_campaign_id"],
            ["id"],
            ondelete="SET NULL",
        )

    op.create_table(
        "marketing_segments",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(length=140), nullable=False),
        sa.Column("description", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("target_entity", sa.String(length=32), nullable=False, server_default="leads"),
        sa.Column("criteria_json", _json_type(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "name", name="uq_mkt_seg_org_name"),
    )
    op.create_index("ix_marketing_segments_organization_id", "marketing_segments", ["organization_id"])

    op.create_table(
        "marketing_campaign_activities",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("campaign_id", sa.Uuid(), sa.ForeignKey("marketing_campaigns.id", ondelete="CASCADE"), nullable=False),
        sa.Column("activity_type", sa.String(length=48), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("scheduled_date", sa.Date(), nullable=True),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="planned"),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_marketing_campaign_activities_organization_id", "marketing_campaign_activities", ["organization_id"])
    op.create_index("ix_marketing_campaign_activities_campaign_id", "marketing_campaign_activities", ["campaign_id"])

    op.create_table(
        "marketing_campaign_expenses",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("campaign_id", sa.Uuid(), sa.ForeignKey("marketing_campaigns.id", ondelete="CASCADE"), nullable=False),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False, server_default="USD"),
        sa.Column("expense_date", sa.Date(), nullable=False),
        sa.Column("vendor_name", sa.String(length=140), nullable=False, server_default=""),
        sa.Column("description", sa.String(length=255), nullable=False),
        sa.Column("finance_transaction_id", sa.Uuid(), sa.ForeignKey("finance_transactions.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("amount > 0", name="ck_mkt_exp_pos"),
    )
    op.create_index("ix_marketing_campaign_expenses_organization_id", "marketing_campaign_expenses", ["organization_id"])
    op.create_index("ix_marketing_campaign_expenses_campaign_id", "marketing_campaign_expenses", ["campaign_id"])

    op.create_table(
        "marketing_lead_attributions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("campaign_id", sa.Uuid(), sa.ForeignKey("marketing_campaigns.id", ondelete="CASCADE"), nullable=False),
        sa.Column("lead_id", sa.Uuid(), sa.ForeignKey("crm_leads.id", ondelete="CASCADE"), nullable=False),
        sa.Column("deal_id", sa.Uuid(), sa.ForeignKey("crm_deals.id", ondelete="SET NULL"), nullable=True),
        sa.Column("touch_type", sa.String(length=24), nullable=False, server_default="first_touch"),
        sa.Column("attributed_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "campaign_id", "lead_id", name="uq_mkt_attr_camp_lead"),
    )
    op.create_index("ix_marketing_lead_attributions_organization_id", "marketing_lead_attributions", ["organization_id"])
    op.create_index("ix_marketing_lead_attributions_campaign_id", "marketing_lead_attributions", ["campaign_id"])
    op.create_index("ix_marketing_lead_attributions_lead_id", "marketing_lead_attributions", ["lead_id"])

    op.create_table(
        "helpdesk_sla_policies",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("priority", sa.String(length=24), nullable=False, server_default="medium"),
        sa.Column("first_response_minutes", sa.Integer(), nullable=False, server_default="240"),
        sa.Column("resolution_minutes", sa.Integer(), nullable=False, server_default="1440"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "name", name="uq_hd_sla_org_name"),
    )
    op.create_index("ix_helpdesk_sla_policies_organization_id", "helpdesk_sla_policies", ["organization_id"])

    op.create_table(
        "helpdesk_escalation_rules",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(length=140), nullable=False),
        sa.Column("priority", sa.String(length=24), nullable=False, server_default="high"),
        sa.Column("escalate_after_minutes", sa.Integer(), nullable=False, server_default="120"),
        sa.Column("target_role_slug", sa.String(length=64), nullable=False, server_default="manager"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_helpdesk_escalation_rules_organization_id", "helpdesk_escalation_rules", ["organization_id"])

    op.create_table(
        "helpdesk_tickets",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("ticket_number", sa.String(length=48), nullable=False),
        sa.Column("subject", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("category", sa.String(length=64), nullable=False, server_default="general"),
        sa.Column("priority", sa.String(length=24), nullable=False, server_default="medium"),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="open"),
        sa.Column("customer_id", sa.Uuid(), sa.ForeignKey("erp_customers.id", ondelete="SET NULL"), nullable=True),
        sa.Column("contact_id", sa.Uuid(), sa.ForeignKey("crm_contacts.id", ondelete="SET NULL"), nullable=True),
        sa.Column("company_id", sa.Uuid(), sa.ForeignKey("crm_companies.id", ondelete="SET NULL"), nullable=True),
        sa.Column("assignee_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("sla_policy_id", sa.Uuid(), sa.ForeignKey("helpdesk_sla_policies.id", ondelete="SET NULL"), nullable=True),
        sa.Column("first_response_due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resolution_due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("first_responded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_escalated", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("escalated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "ticket_number", name="uq_hd_tkt_org_num"),
    )
    op.create_index("ix_helpdesk_tickets_organization_id", "helpdesk_tickets", ["organization_id"])
    op.create_index("ix_hd_tkt_org_status", "helpdesk_tickets", ["organization_id", "status"])

    op.create_table(
        "helpdesk_ticket_comments",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("ticket_id", sa.Uuid(), sa.ForeignKey("helpdesk_tickets.id", ondelete="CASCADE"), nullable=False),
        sa.Column("author_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("is_internal", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_helpdesk_ticket_comments_organization_id", "helpdesk_ticket_comments", ["organization_id"])
    op.create_index("ix_hd_cmt_org_tkt", "helpdesk_ticket_comments", ["organization_id", "ticket_id"])

    op.create_table(
        "helpdesk_ticket_attachments",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("ticket_id", sa.Uuid(), sa.ForeignKey("helpdesk_tickets.id", ondelete="CASCADE"), nullable=False),
        sa.Column("is_internal", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("mime_type", sa.String(length=120), nullable=False),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False),
        sa.Column("sha256_hex", sa.String(length=64), nullable=False),
        sa.Column("storage_key", sa.String(length=255), nullable=False),
        sa.Column("uploaded_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_helpdesk_ticket_attachments_organization_id", "helpdesk_ticket_attachments", ["organization_id"])
    op.create_index("ix_helpdesk_ticket_attachments_ticket_id", "helpdesk_ticket_attachments", ["ticket_id"])

    op.create_table(
        "helpdesk_ticket_history",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("ticket_id", sa.Uuid(), sa.ForeignKey("helpdesk_tickets.id", ondelete="CASCADE"), nullable=False),
        sa.Column("actor_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("event_type", sa.String(length=48), nullable=False),
        sa.Column("from_value", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("to_value", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("summary", sa.String(length=255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_helpdesk_ticket_history_organization_id", "helpdesk_ticket_history", ["organization_id"])
    op.create_index("ix_helpdesk_ticket_history_ticket_id", "helpdesk_ticket_history", ["ticket_id"])


def downgrade() -> None:
    op.drop_table("helpdesk_ticket_history")
    op.drop_table("helpdesk_ticket_attachments")
    op.drop_table("helpdesk_ticket_comments")
    op.drop_table("helpdesk_tickets")
    op.drop_table("helpdesk_escalation_rules")
    op.drop_table("helpdesk_sla_policies")
    op.drop_table("marketing_lead_attributions")
    op.drop_table("marketing_campaign_expenses")
    op.drop_table("marketing_campaign_activities")
    op.drop_table("marketing_segments")

    with op.batch_alter_table("crm_leads") as batch_op:
        batch_op.drop_constraint("fk_crm_leads_campaign", type_="foreignkey")
        batch_op.drop_index("ix_crm_leads_source_campaign_id")
        batch_op.drop_column("source_campaign_id")

    op.drop_table("marketing_campaigns")
