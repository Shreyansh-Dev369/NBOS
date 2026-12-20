"""NBOS V2 HRMS module schema and department hierarchy extension.

Revision ID: 0014_v2_hrms
Revises: 0013_v1_release_hardening
Create Date: 2026-12-20
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014_v2_hrms"
down_revision: str | Sequence[str] | None = "0013_v1_release_hardening"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Extend shared erp_departments table with hierarchy and metadata
    with op.batch_alter_table("erp_departments") as batch_op:
        batch_op.add_column(
            sa.Column("description", sa.String(length=255), nullable=False, server_default="")
        )
        batch_op.add_column(
            sa.Column("cost_center", sa.String(length=48), nullable=False, server_default="")
        )
        batch_op.add_column(sa.Column("parent_department_id", sa.Uuid(), nullable=True))
        batch_op.create_index("ix_erp_departments_parent_department_id", ["parent_department_id"])
        batch_op.create_foreign_key(
            "fk_erp_dept_parent",
            "erp_departments",
            ["parent_department_id"],
            ["id"],
            ondelete="SET NULL",
        )

    op.create_table(
        "hr_teams",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "department_id",
            sa.Uuid(),
            sa.ForeignKey("erp_departments.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("description", sa.String(length=255), nullable=False, server_default=""),
        sa.Column(
            "lead_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "code", name="uq_hr_team_org_code"),
    )
    op.create_index("ix_hr_teams_organization_id", "hr_teams", ["organization_id"])
    op.create_index("ix_hr_teams_department_id", "hr_teams", ["department_id"])

    op.create_table(
        "hr_designations",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("title", sa.String(length=120), nullable=False),
        sa.Column("level", sa.String(length=32), nullable=False, server_default="IC"),
        sa.Column("description", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "code", name="uq_hr_desig_org_code"),
    )
    op.create_index("ix_hr_designations_organization_id", "hr_designations", ["organization_id"])

    op.create_table(
        "hr_employees",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("employee_code", sa.String(length=32), nullable=False),
        sa.Column("first_name", sa.String(length=100), nullable=False),
        sa.Column("last_name", sa.String(length=100), nullable=False, server_default=""),
        sa.Column("work_email", sa.String(length=320), nullable=False),
        sa.Column("work_phone", sa.String(length=48), nullable=False, server_default=""),
        sa.Column("job_title", sa.String(length=120), nullable=False, server_default=""),
        sa.Column(
            "department_id",
            sa.Uuid(),
            sa.ForeignKey("erp_departments.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "team_id",
            sa.Uuid(),
            sa.ForeignKey("hr_teams.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "designation_id",
            sa.Uuid(),
            sa.ForeignKey("hr_designations.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "manager_employee_id",
            sa.Uuid(),
            sa.ForeignKey("hr_employees.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("employment_type", sa.String(length=32), nullable=False, server_default="full_time"),
        sa.Column("employment_status", sa.String(length=32), nullable=False, server_default="active"),
        sa.Column("joining_date", sa.Date(), nullable=False),
        sa.Column("exit_date", sa.Date(), nullable=True),
        sa.Column("work_location", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("timezone", sa.String(length=64), nullable=False, server_default="UTC"),
        sa.Column("personal_email", sa.String(length=320), nullable=False, server_default=""),
        sa.Column("personal_phone", sa.String(length=48), nullable=False, server_default=""),
        sa.Column("date_of_birth", sa.Date(), nullable=True),
        sa.Column("home_address", sa.Text(), nullable=False, server_default=""),
        sa.Column("national_id_masked", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("emergency_contact_name", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("emergency_contact_phone", sa.String(length=48), nullable=False, server_default=""),
        sa.Column("hired_from_application_id", sa.Uuid(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "employee_code", name="uq_hr_emp_org_code"),
    )
    op.create_index("ix_hr_employees_organization_id", "hr_employees", ["organization_id"])
    op.create_index("ix_hr_emp_org_dept", "hr_employees", ["organization_id", "department_id"])
    op.create_index("ix_hr_emp_org_status", "hr_employees", ["organization_id", "employment_status"])
    op.create_index("ix_hr_emp_org_user", "hr_employees", ["organization_id", "user_id"])

    op.create_table(
        "hr_employment_history",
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
        sa.Column("event_type", sa.String(length=48), nullable=False),
        sa.Column("effective_date", sa.Date(), nullable=False),
        sa.Column("summary", sa.String(length=255), nullable=False),
        sa.Column("previous_value", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("new_value", sa.String(length=255), nullable=False, server_default=""),
        sa.Column(
            "actor_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_hr_employment_history_organization_id", "hr_employment_history", ["organization_id"])
    op.create_index("ix_hr_hist_org_emp", "hr_employment_history", ["organization_id", "employee_id"])

    op.create_table(
        "hr_employee_documents",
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
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("category", sa.String(length=48), nullable=False, server_default="general"),
        sa.Column("is_confidential", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("mime_type", sa.String(length=120), nullable=False),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False),
        sa.Column("sha256_hex", sa.String(length=64), nullable=False),
        sa.Column("storage_key", sa.String(length=255), nullable=False),
        sa.Column(
            "uploaded_by_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_hr_employee_documents_organization_id", "hr_employee_documents", ["organization_id"])
    op.create_index("ix_hr_docs_org_emp", "hr_employee_documents", ["organization_id", "employee_id"])

    op.create_table(
        "hr_attendance_records",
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
        sa.Column("attendance_date", sa.Date(), nullable=False),
        sa.Column("timezone", sa.String(length=64), nullable=False, server_default="UTC"),
        sa.Column("check_in_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("check_out_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("break_minutes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("working_hours", sa.Numeric(6, 2), nullable=False, server_default="0.00"),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="present"),
        sa.Column("is_late", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("is_early_departure", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("source", sa.String(length=32), nullable=False, server_default="manual_web"),
        sa.Column("notes", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "employee_id", "attendance_date", name="uq_hr_att_org_emp_date"),
        sa.CheckConstraint("break_minutes >= 0", name="ck_hr_att_break_nonneg"),
    )
    op.create_index("ix_hr_attendance_records_organization_id", "hr_attendance_records", ["organization_id"])
    op.create_index("ix_hr_att_org_date", "hr_attendance_records", ["organization_id", "attendance_date"])

    op.create_table(
        "hr_attendance_corrections",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "attendance_record_id",
            sa.Uuid(),
            sa.ForeignKey("hr_attendance_records.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "employee_id",
            sa.Uuid(),
            sa.ForeignKey("hr_employees.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("attendance_date", sa.Date(), nullable=False),
        sa.Column("requested_check_in_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("requested_check_out_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("requested_break_minutes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="pending"),
        sa.Column(
            "reviewed_by_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_notes", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_hr_attendance_corrections_organization_id", "hr_attendance_corrections", ["organization_id"])
    op.create_index("ix_hr_att_corr_org_status", "hr_attendance_corrections", ["organization_id", "status"])

    op.create_table(
        "hr_leave_types",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("is_paid", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("requires_approval", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("default_annual_days", sa.Numeric(6, 2), nullable=False, server_default="0.00"),
        sa.Column("max_carry_forward_days", sa.Numeric(6, 2), nullable=False, server_default="0.00"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "code", name="uq_hr_leave_type_org_code"),
    )
    op.create_index("ix_hr_leave_types_organization_id", "hr_leave_types", ["organization_id"])

    op.create_table(
        "hr_leave_policies",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column(
            "leave_type_id",
            sa.Uuid(),
            sa.ForeignKey("hr_leave_types.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("employment_type", sa.String(length=32), nullable=False, server_default="all"),
        sa.Column("annual_allowance_days", sa.Numeric(6, 2), nullable=False, server_default="0.00"),
        sa.Column("accrual_frequency", sa.String(length=24), nullable=False, server_default="annual"),
        sa.Column("min_notice_days", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("approval_levels", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "name", name="uq_hr_leave_policy_org_name"),
    )
    op.create_index("ix_hr_leave_policies_organization_id", "hr_leave_policies", ["organization_id"])

    op.create_table(
        "hr_leave_balances",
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
            "leave_type_id",
            sa.Uuid(),
            sa.ForeignKey("hr_leave_types.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("allocated_days", sa.Numeric(6, 2), nullable=False, server_default="0.00"),
        sa.Column("carried_forward_days", sa.Numeric(6, 2), nullable=False, server_default="0.00"),
        sa.Column("used_days", sa.Numeric(6, 2), nullable=False, server_default="0.00"),
        sa.Column("pending_days", sa.Numeric(6, 2), nullable=False, server_default="0.00"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "organization_id",
            "employee_id",
            "leave_type_id",
            "year",
            name="uq_hr_leave_bal_org_emp_type_yr",
        ),
    )
    op.create_index("ix_hr_leave_balances_organization_id", "hr_leave_balances", ["organization_id"])

    op.create_table(
        "hr_leave_requests",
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
            "leave_type_id",
            sa.Uuid(),
            sa.ForeignKey("hr_leave_types.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("days_count", sa.Numeric(6, 2), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False, server_default=""),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="pending"),
        sa.Column(
            "approver_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("rejection_reason", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("days_count > 0", name="ck_hr_leave_req_days_pos"),
    )
    op.create_index("ix_hr_leave_requests_organization_id", "hr_leave_requests", ["organization_id"])
    op.create_index("ix_hr_leave_req_org_status", "hr_leave_requests", ["organization_id", "status"])
    op.create_index(
        "ix_hr_leave_req_org_dates",
        "hr_leave_requests",
        ["organization_id", "start_date", "end_date"],
    )

    op.create_table(
        "hr_job_openings",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column(
            "department_id",
            sa.Uuid(),
            sa.ForeignKey("erp_departments.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "designation_id",
            sa.Uuid(),
            sa.ForeignKey("hr_designations.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "hiring_manager_employee_id",
            sa.Uuid(),
            sa.ForeignKey("hr_employees.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("employment_type", sa.String(length=32), nullable=False, server_default="full_time"),
        sa.Column("location", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("headcount", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("requirements", sa.Text(), nullable=False, server_default=""),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="open"),
        sa.Column("opened_at", sa.Date(), nullable=False),
        sa.Column("target_close_date", sa.Date(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "code", name="uq_hr_job_org_code"),
    )
    op.create_index("ix_hr_job_openings_organization_id", "hr_job_openings", ["organization_id"])
    op.create_index("ix_hr_job_org_status", "hr_job_openings", ["organization_id", "status"])

    op.create_table(
        "hr_candidates",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("full_name", sa.String(length=180), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("phone", sa.String(length=48), nullable=False, server_default=""),
        sa.Column("current_company", sa.String(length=140), nullable=False, server_default=""),
        sa.Column("source", sa.String(length=48), nullable=False, server_default="direct"),
        sa.Column("resume_url", sa.String(length=512), nullable=False, server_default=""),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_hr_candidates_organization_id", "hr_candidates", ["organization_id"])
    op.create_index("ix_hr_cand_org_email", "hr_candidates", ["organization_id", "email"])

    op.create_table(
        "hr_job_applications",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "job_opening_id",
            sa.Uuid(),
            sa.ForeignKey("hr_job_openings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "candidate_id",
            sa.Uuid(),
            sa.ForeignKey("hr_candidates.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("stage", sa.String(length=24), nullable=False, server_default="applied"),
        sa.Column("offer_status", sa.String(length=24), nullable=False, server_default="none"),
        sa.Column("hiring_decision", sa.String(length=24), nullable=False, server_default="pending"),
        sa.Column("decision_notes", sa.Text(), nullable=False, server_default=""),
        sa.Column(
            "decided_by_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "converted_employee_id",
            sa.Uuid(),
            sa.ForeignKey("hr_employees.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("applied_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "job_opening_id", "candidate_id", name="uq_hr_app_org_job_cand"),
    )
    op.create_index("ix_hr_job_applications_organization_id", "hr_job_applications", ["organization_id"])
    op.create_index("ix_hr_app_org_stage", "hr_job_applications", ["organization_id", "stage"])

    op.create_table(
        "hr_interviews",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id",
            sa.Uuid(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "application_id",
            sa.Uuid(),
            sa.ForeignKey("hr_job_applications.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "interviewer_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("round_name", sa.String(length=80), nullable=False),
        sa.Column("scheduled_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("duration_minutes", sa.Integer(), nullable=False, server_default="45"),
        sa.Column("meeting_link", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="scheduled"),
        sa.Column("rating", sa.Integer(), nullable=True),
        sa.Column("feedback", sa.Text(), nullable=False, server_default=""),
        sa.Column("recommendation", sa.String(length=24), nullable=False, server_default="pending"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_hr_interviews_organization_id", "hr_interviews", ["organization_id"])
    op.create_index("ix_hr_int_org_app", "hr_interviews", ["organization_id", "application_id"])


def downgrade() -> None:
    op.drop_table("hr_interviews")
    op.drop_table("hr_job_applications")
    op.drop_table("hr_candidates")
    op.drop_table("hr_job_openings")
    op.drop_table("hr_leave_requests")
    op.drop_table("hr_leave_balances")
    op.drop_table("hr_leave_policies")
    op.drop_table("hr_leave_types")
    op.drop_table("hr_attendance_corrections")
    op.drop_table("hr_attendance_records")
    op.drop_table("hr_employee_documents")
    op.drop_table("hr_employment_history")
    op.drop_table("hr_employees")
    op.drop_table("hr_designations")
    op.drop_table("hr_teams")

    with op.batch_alter_table("erp_departments") as batch_op:
        batch_op.drop_constraint("fk_erp_dept_parent", type_="foreignkey")
        batch_op.drop_index("ix_erp_departments_parent_department_id")
        batch_op.drop_column("parent_department_id")
        batch_op.drop_column("cost_center")
        batch_op.drop_column("description")
