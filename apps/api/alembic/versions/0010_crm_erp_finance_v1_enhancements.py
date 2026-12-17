"""CRM, ERP Core, and Finance V1 workflow enhancements & integrity constraints.

Revision ID: 0010_crm_erp_finance_v1_enhancements
Revises: 0009_user_preferences
Create Date: 2026-12-17
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0010_crm_erp_finance_v1_enhancements"
down_revision: str | Sequence[str] | None = "0009_user_preferences"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # CRM Companies
    op.add_column(
        "crm_companies",
        sa.Column("email", sa.String(length=320), nullable=False, server_default=""),
    )
    op.add_column(
        "crm_companies",
        sa.Column(
            "erp_customer_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("erp_customers.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index(
        "ix_crm_companies_erp_customer_id",
        "crm_companies",
        ["erp_customer_id"],
    )

    # CRM Leads
    op.add_column(
        "crm_leads",
        sa.Column("job_title", sa.String(length=120), nullable=False, server_default=""),
    )
    op.add_column(
        "crm_leads",
        sa.Column("next_follow_up_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "crm_leads",
        sa.Column("last_activity_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "crm_leads",
        sa.Column(
            "is_archived",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    op.create_index("ix_crm_leads_org_archived", "crm_leads", ["organization_id", "is_archived"])

    # CRM Deals
    op.add_column(
        "crm_deals",
        sa.Column("erp_customer_id", sa.Uuid(as_uuid=True), sa.ForeignKey("erp_customers.id", ondelete="SET NULL"), nullable=True),
    )
    op.add_column(
        "crm_deals",
        sa.Column("probability", sa.Integer(), nullable=False, server_default="20"),
    )
    op.add_column(
        "crm_deals",
        sa.Column("lost_reason", sa.String(length=255), nullable=False, server_default=""),
    )
    op.create_index("ix_crm_deals_erp_customer_id", "crm_deals", ["erp_customer_id"])

    # ERP Products
    op.add_column(
        "erp_products",
        sa.Column("unit", sa.String(length=32), nullable=False, server_default="unit"),
    )
    op.add_column(
        "erp_products",
        sa.Column("cost_price", sa.Numeric(precision=14, scale=2), nullable=True),
    )

    # Finance Invoices & Payments
    op.add_column(
        "finance_invoices",
        sa.Column(
            "payment_terms",
            sa.String(length=64),
            nullable=False,
            server_default="Net 30",
        ),
    )
    op.add_column(
        "finance_invoices",
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "finance_invoices",
        sa.Column(
            "sent_by_user_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "finance_invoices",
        sa.Column("void_reason", sa.String(length=255), nullable=False, server_default=""),
    )
    op.add_column(
        "finance_invoices",
        sa.Column("voided_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "finance_invoices",
        sa.Column(
            "voided_by_user_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "finance_payments",
        sa.Column("idempotency_key", sa.String(length=80), nullable=True),
    )
    op.create_index(
        "uq_finance_pay_org_inv_idem",
        "finance_payments",
        ["organization_id", "invoice_id", "idempotency_key"],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index("uq_finance_pay_org_inv_idem", table_name="finance_payments")
    op.drop_column("finance_payments", "idempotency_key")
    op.drop_column("finance_invoices", "voided_by_user_id")
    op.drop_column("finance_invoices", "voided_at")
    op.drop_column("finance_invoices", "void_reason")
    op.drop_column("finance_invoices", "sent_by_user_id")
    op.drop_column("finance_invoices", "sent_at")
    op.drop_column("finance_invoices", "payment_terms")

    op.drop_column("erp_products", "cost_price")
    op.drop_column("erp_products", "unit")

    op.drop_index("ix_crm_deals_erp_customer_id", table_name="crm_deals")
    op.drop_column("crm_deals", "lost_reason")
    op.drop_column("crm_deals", "probability")
    op.drop_column("crm_deals", "erp_customer_id")

    op.drop_index("ix_crm_leads_org_archived", table_name="crm_leads")
    op.drop_column("crm_leads", "is_archived")
    op.drop_column("crm_leads", "last_activity_at")
    op.drop_column("crm_leads", "next_follow_up_at")
    op.drop_column("crm_leads", "job_title")

    op.drop_index("ix_crm_companies_erp_customer_id", table_name="crm_companies")
    op.drop_column("crm_companies", "erp_customer_id")
    op.drop_column("crm_companies", "email")
