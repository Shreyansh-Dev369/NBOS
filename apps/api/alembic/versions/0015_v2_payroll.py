"""NBOS V2 Payroll schema (jurisdiction-separated non-statutory core engine).

Revision ID: 0015_v2_payroll
Revises: 0014_v2_hrms
Create Date: 2026-12-20
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0015_v2_payroll"
down_revision: str | Sequence[str] | None = "0014_v2_hrms"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _json_type() -> sa.types.TypeEngine[object]:
    return sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def upgrade() -> None:
    op.create_table(
        "payroll_rule_sets",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=140), nullable=False),
        sa.Column("jurisdiction_code", sa.String(length=32), nullable=False, server_default="GENERIC"),
        sa.Column("version", sa.String(length=32), nullable=False, server_default="1.0.0"),
        sa.Column("effective_from", sa.Date(), nullable=False),
        sa.Column("effective_to", sa.Date(), nullable=True),
        sa.Column("statutory_compliance_claimed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("source_reference", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("rules_json", _json_type(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "jurisdiction_code", "version", name="uq_payroll_rule_org_jur_ver"),
    )
    op.create_index("ix_payroll_rule_sets_organization_id", "payroll_rule_sets", ["organization_id"])

    op.create_table(
        "payroll_salary_components",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("kind", sa.String(length=28), nullable=False),
        sa.Column("calc_method", sa.String(length=24), nullable=False, server_default="fixed"),
        sa.Column("default_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("default_percent", sa.Numeric(6, 2), nullable=False, server_default="0.00"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "code", name="uq_payroll_comp_org_code"),
    )
    op.create_index("ix_payroll_salary_components_organization_id", "payroll_salary_components", ["organization_id"])

    op.create_table(
        "payroll_salary_structures",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False, server_default="USD"),
        sa.Column("pay_frequency", sa.String(length=24), nullable=False, server_default="monthly"),
        sa.Column("description", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "code", name="uq_payroll_struct_org_code"),
    )
    op.create_index("ix_payroll_salary_structures_organization_id", "payroll_salary_structures", ["organization_id"])

    op.create_table(
        "payroll_salary_structure_items",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "structure_id",
            sa.Uuid(),
            sa.ForeignKey("payroll_salary_structures.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "component_id",
            sa.Uuid(),
            sa.ForeignKey("payroll_salary_components.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("amount_override", sa.Numeric(14, 2), nullable=True),
        sa.Column("percent_override", sa.Numeric(6, 2), nullable=True),
        sa.UniqueConstraint("structure_id", "component_id", name="uq_payroll_struct_item_comp"),
    )
    op.create_index("ix_payroll_salary_structure_items_organization_id", "payroll_salary_structure_items", ["organization_id"])
    op.create_index("ix_payroll_salary_structure_items_structure_id", "payroll_salary_structure_items", ["structure_id"])

    op.create_table(
        "payroll_employee_compensations",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "employee_id",
            sa.Uuid(),
            sa.ForeignKey("hr_employees.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "salary_structure_id",
            sa.Uuid(),
            sa.ForeignKey("payroll_salary_structures.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("base_salary", sa.Numeric(14, 2), nullable=False),
        sa.Column("currency", sa.String(length=3), nullable=False, server_default="USD"),
        sa.Column("pay_frequency", sa.String(length=24), nullable=False, server_default="monthly"),
        sa.Column("payment_method", sa.String(length=32), nullable=False, server_default="bank_transfer"),
        sa.Column("bank_account_last4", sa.String(length=8), nullable=False, server_default=""),
        sa.Column("effective_from", sa.Date(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("base_salary >= 0", name="ck_payroll_comp_base_nonneg"),
    )
    op.create_index("ix_payroll_employee_compensations_organization_id", "payroll_employee_compensations", ["organization_id"])
    op.create_index("ix_payroll_emp_comp_org_emp", "payroll_employee_compensations", ["organization_id", "employee_id"])

    op.create_table(
        "payroll_periods",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("pay_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="open"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "code", name="uq_payroll_period_org_code"),
    )
    op.create_index("ix_payroll_periods_organization_id", "payroll_periods", ["organization_id"])

    op.create_table(
        "payroll_runs",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("run_number", sa.String(length=48), nullable=False),
        sa.Column(
            "period_id",
            sa.Uuid(),
            sa.ForeignKey("payroll_periods.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "rule_set_id",
            sa.Uuid(),
            sa.ForeignKey("payroll_rule_sets.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("currency", sa.String(length=3), nullable=False, server_default="USD"),
        sa.Column("status", sa.String(length=28), nullable=False, server_default="draft"),
        sa.Column("employee_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("total_gross", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("total_deductions", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("total_net", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("total_employer_contributions", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("statutory_compliance_claimed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("idempotency_key", sa.String(length=80), nullable=True),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "approved_by_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finalized_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "reconciled_transaction_id",
            sa.Uuid(),
            sa.ForeignKey("finance_transactions.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("rejection_reason", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "run_number", name="uq_payroll_run_org_num"),
    )
    op.create_index("ix_payroll_runs_organization_id", "payroll_runs", ["organization_id"])
    op.create_index("uq_payroll_run_org_idem", "payroll_runs", ["organization_id", "idempotency_key"], unique=True)

    op.create_table(
        "payroll_run_items",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "payroll_run_id",
            sa.Uuid(),
            sa.ForeignKey("payroll_runs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "employee_id",
            sa.Uuid(),
            sa.ForeignKey("hr_employees.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("base_salary", sa.Numeric(14, 2), nullable=False),
        sa.Column("total_earnings", sa.Numeric(14, 2), nullable=False),
        sa.Column("total_adjustments", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("gross_pay", sa.Numeric(14, 2), nullable=False),
        sa.Column("total_deductions", sa.Numeric(14, 2), nullable=False),
        sa.Column("employer_contributions", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("net_pay", sa.Numeric(14, 2), nullable=False),
        sa.Column("breakdown_json", _json_type(), nullable=False),
        sa.UniqueConstraint("payroll_run_id", "employee_id", name="uq_payroll_item_run_emp"),
    )
    op.create_index("ix_payroll_run_items_organization_id", "payroll_run_items", ["organization_id"])
    op.create_index("ix_payroll_run_items_payroll_run_id", "payroll_run_items", ["payroll_run_id"])

    op.create_table(
        "payroll_adjustments",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "period_id",
            sa.Uuid(),
            sa.ForeignKey("payroll_periods.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "employee_id",
            sa.Uuid(),
            sa.ForeignKey("hr_employees.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("kind", sa.String(length=28), nullable=False),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("reason", sa.String(length=255), nullable=False),
        sa.Column(
            "created_by_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("amount > 0", name="ck_payroll_adj_positive"),
    )
    op.create_index("ix_payroll_adjustments_organization_id", "payroll_adjustments", ["organization_id"])
    op.create_index("ix_payroll_adjustments_period_id", "payroll_adjustments", ["period_id"])

    op.create_table(
        "payroll_payslips",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("payslip_number", sa.String(length=48), nullable=False),
        sa.Column(
            "payroll_run_id",
            sa.Uuid(),
            sa.ForeignKey("payroll_runs.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "period_id",
            sa.Uuid(),
            sa.ForeignKey("payroll_periods.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "employee_id",
            sa.Uuid(),
            sa.ForeignKey("hr_employees.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("currency", sa.String(length=3), nullable=False, server_default="USD"),
        sa.Column("gross_pay", sa.Numeric(14, 2), nullable=False),
        sa.Column("total_deductions", sa.Numeric(14, 2), nullable=False),
        sa.Column("net_pay", sa.Numeric(14, 2), nullable=False),
        sa.Column("statutory_compliance_claimed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("snapshot_json", _json_type(), nullable=False),
        sa.Column("issued_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("payroll_run_id", "employee_id", name="uq_payroll_slip_run_emp"),
        sa.UniqueConstraint("organization_id", "payslip_number", name="uq_payroll_slip_org_num"),
    )
    op.create_index("ix_payroll_payslips_organization_id", "payroll_payslips", ["organization_id"])
    op.create_index("ix_payroll_payslips_employee_id", "payroll_payslips", ["employee_id"])


def downgrade() -> None:
    op.drop_table("payroll_payslips")
    op.drop_table("payroll_adjustments")
    op.drop_table("payroll_run_items")
    op.drop_table("payroll_runs")
    op.drop_table("payroll_periods")
    op.drop_table("payroll_employee_compensations")
    op.drop_table("payroll_salary_structure_items")
    op.drop_table("payroll_salary_structures")
    op.drop_table("payroll_salary_components")
    op.drop_table("payroll_rule_sets")
