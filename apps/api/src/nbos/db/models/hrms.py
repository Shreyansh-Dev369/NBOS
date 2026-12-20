"""HRMS ORM models: teams, designations, employees, attendance, leave, and recruitment."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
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

from nbos.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, utc_now


class HRTeam(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "hr_teams"
    __table_args__ = (UniqueConstraint("organization_id", "code", name="uq_hr_team_org_code"),)

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("erp_departments.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    lead_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class HRDesignation(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "hr_designations"
    __table_args__ = (UniqueConstraint("organization_id", "code", name="uq_hr_desig_org_code"),)

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    level: Mapped[str] = mapped_column(String(32), default="IC", nullable=False)
    description: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class HREmployee(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "hr_employees"
    __table_args__ = (
        UniqueConstraint("organization_id", "employee_code", name="uq_hr_emp_org_code"),
        Index("ix_hr_emp_org_dept", "organization_id", "department_id"),
        Index("ix_hr_emp_org_status", "organization_id", "employment_status"),
        Index("ix_hr_emp_org_user", "organization_id", "user_id"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    employee_code: Mapped[str] = mapped_column(String(32), nullable=False)
    first_name: Mapped[str] = mapped_column(String(100), nullable=False)
    last_name: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    work_email: Mapped[str] = mapped_column(String(320), nullable=False)
    work_phone: Mapped[str] = mapped_column(String(48), default="", nullable=False)
    job_title: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("erp_departments.id", ondelete="SET NULL"),
        nullable=True,
    )
    team_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_teams.id", ondelete="SET NULL"),
        nullable=True,
    )
    designation_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_designations.id", ondelete="SET NULL"),
        nullable=True,
    )
    manager_employee_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_employees.id", ondelete="SET NULL"),
        nullable=True,
    )
    employment_type: Mapped[str] = mapped_column(
        String(32), default="full_time", nullable=False
    )  # full_time | part_time | contractor | intern
    employment_status: Mapped[str] = mapped_column(
        String(32), default="active", nullable=False
    )  # active | probation | on_leave | notice_period | resigned | terminated
    joining_date: Mapped[date] = mapped_column(Date, nullable=False)
    exit_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    work_location: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    timezone: Mapped[str] = mapped_column(String(64), default="UTC", nullable=False)
    # Restricted PII; returned only with hr.employees.sensitive.read or self-access rules
    personal_email: Mapped[str] = mapped_column(String(320), default="", nullable=False)
    personal_phone: Mapped[str] = mapped_column(String(48), default="", nullable=False)
    date_of_birth: Mapped[date | None] = mapped_column(Date, nullable=True)
    home_address: Mapped[str] = mapped_column(Text, default="", nullable=False)
    national_id_masked: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    emergency_contact_name: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    emergency_contact_phone: Mapped[str] = mapped_column(String(48), default="", nullable=False)
    hired_from_application_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), nullable=True
    )
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)

    department: Mapped[Any] = relationship("ERPDepartment")
    team: Mapped[HRTeam | None] = relationship()
    designation: Mapped[HRDesignation | None] = relationship()
    manager: Mapped[HREmployee | None] = relationship(remote_side="HREmployee.id")


class HREmploymentHistory(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "hr_employment_history"
    __table_args__ = (Index("ix_hr_hist_org_emp", "organization_id", "employee_id"),)

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_employees.id", ondelete="CASCADE"),
        nullable=False,
    )
    event_type: Mapped[str] = mapped_column(
        String(48), nullable=False
    )  # hired | status_change | promotion | transfer | manager_change | exit
    effective_date: Mapped[date] = mapped_column(Date, nullable=False)
    summary: Mapped[str] = mapped_column(String(255), nullable=False)
    previous_value: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    new_value: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class HREmployeeDocument(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "hr_employee_documents"
    __table_args__ = (Index("ix_hr_docs_org_emp", "organization_id", "employee_id"),)

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_employees.id", ondelete="CASCADE"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str] = mapped_column(
        String(48), default="general", nullable=False
    )  # contract | identity | policy | certification | general
    is_confidential: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(120), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    sha256_hex: Mapped[str] = mapped_column(String(64), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(255), nullable=False)
    uploaded_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )


class HRAttendanceRecord(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "hr_attendance_records"
    __table_args__ = (
        UniqueConstraint(
            "organization_id",
            "employee_id",
            "attendance_date",
            name="uq_hr_att_org_emp_date",
        ),
        CheckConstraint("break_minutes >= 0", name="ck_hr_att_break_nonneg"),
        Index("ix_hr_att_org_date", "organization_id", "attendance_date"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_employees.id", ondelete="CASCADE"),
        nullable=False,
    )
    attendance_date: Mapped[date] = mapped_column(Date, nullable=False)
    timezone: Mapped[str] = mapped_column(String(64), default="UTC", nullable=False)
    check_in_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    check_out_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    break_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    working_hours: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0.00"), nullable=False
    )
    status: Mapped[str] = mapped_column(
        String(24), default="present", nullable=False
    )  # present | late | half_day | absent | on_leave | holiday
    is_late: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_early_departure: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    source: Mapped[str] = mapped_column(
        String(32), default="manual_web", nullable=False
    )  # Honest: manual_web | correction_approved
    notes: Mapped[str] = mapped_column(String(255), default="", nullable=False)

    employee: Mapped[HREmployee] = relationship()


class HRAttendanceCorrection(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "hr_attendance_corrections"
    __table_args__ = (Index("ix_hr_att_corr_org_status", "organization_id", "status"),)

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    attendance_record_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_attendance_records.id", ondelete="SET NULL"),
        nullable=True,
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_employees.id", ondelete="CASCADE"),
        nullable=False,
    )
    attendance_date: Mapped[date] = mapped_column(Date, nullable=False)
    requested_check_in_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    requested_check_out_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    requested_break_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        String(24), default="pending", nullable=False
    )  # pending | approved | rejected
    reviewed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    review_notes: Mapped[str] = mapped_column(String(255), default="", nullable=False)

    employee: Mapped[HREmployee] = relationship()


class HRLeaveType(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "hr_leave_types"
    __table_args__ = (
        UniqueConstraint("organization_id", "code", name="uq_hr_leave_type_org_code"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    is_paid: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    requires_approval: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    default_annual_days: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0.00"), nullable=False
    )
    max_carry_forward_days: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0.00"), nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class HRLeavePolicy(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "hr_leave_policies"
    __table_args__ = (
        UniqueConstraint("organization_id", "name", name="uq_hr_leave_policy_org_name"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    leave_type_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_leave_types.id", ondelete="CASCADE"),
        nullable=False,
    )
    employment_type: Mapped[str] = mapped_column(String(32), default="all", nullable=False)
    annual_allowance_days: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0.00"), nullable=False
    )
    accrual_frequency: Mapped[str] = mapped_column(
        String(24), default="annual", nullable=False
    )  # annual | monthly | manual
    min_notice_days: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    approval_levels: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    leave_type: Mapped[HRLeaveType] = relationship()


class HRLeaveBalance(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "hr_leave_balances"
    __table_args__ = (
        UniqueConstraint(
            "organization_id",
            "employee_id",
            "leave_type_id",
            "year",
            name="uq_hr_leave_bal_org_emp_type_yr",
        ),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_employees.id", ondelete="CASCADE"),
        nullable=False,
    )
    leave_type_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_leave_types.id", ondelete="CASCADE"),
        nullable=False,
    )
    year: Mapped[int] = mapped_column(Integer, nullable=False)
    allocated_days: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0.00"), nullable=False
    )
    carried_forward_days: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0.00"), nullable=False
    )
    used_days: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0.00"), nullable=False
    )
    pending_days: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0.00"), nullable=False
    )

    leave_type: Mapped[HRLeaveType] = relationship()
    employee: Mapped[HREmployee] = relationship()


class HRLeaveRequest(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "hr_leave_requests"
    __table_args__ = (
        CheckConstraint("days_count > 0", name="ck_hr_leave_req_days_pos"),
        Index("ix_hr_leave_req_org_status", "organization_id", "status"),
        Index("ix_hr_leave_req_org_dates", "organization_id", "start_date", "end_date"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_employees.id", ondelete="CASCADE"),
        nullable=False,
    )
    leave_type_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_leave_types.id", ondelete="RESTRICT"),
        nullable=False,
    )
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    days_count: Mapped[Decimal] = mapped_column(Numeric(6, 2), nullable=False)
    reason: Mapped[str] = mapped_column(Text, default="", nullable=False)
    status: Mapped[str] = mapped_column(
        String(24), default="pending", nullable=False
    )  # pending | approved | rejected | cancelled
    approver_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    rejection_reason: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    employee: Mapped[HREmployee] = relationship()
    leave_type: Mapped[HRLeaveType] = relationship()


class HRJobOpening(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "hr_job_openings"
    __table_args__ = (
        UniqueConstraint("organization_id", "code", name="uq_hr_job_org_code"),
        Index("ix_hr_job_org_status", "organization_id", "status"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("erp_departments.id", ondelete="SET NULL"),
        nullable=True,
    )
    designation_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_designations.id", ondelete="SET NULL"),
        nullable=True,
    )
    hiring_manager_employee_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_employees.id", ondelete="SET NULL"),
        nullable=True,
    )
    employment_type: Mapped[str] = mapped_column(String(32), default="full_time", nullable=False)
    location: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    headcount: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    requirements: Mapped[str] = mapped_column(Text, default="", nullable=False)
    status: Mapped[str] = mapped_column(
        String(24), default="open", nullable=False
    )  # draft | open | on_hold | closed | filled
    opened_at: Mapped[date] = mapped_column(Date, nullable=False)
    target_close_date: Mapped[date | None] = mapped_column(Date, nullable=True)

    department: Mapped[Any] = relationship("ERPDepartment")


class HRCandidate(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Candidate records strictly separated from HREmployee until explicit hiring conversion."""

    __tablename__ = "hr_candidates"
    __table_args__ = (Index("ix_hr_cand_org_email", "organization_id", "email"),)

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    full_name: Mapped[str] = mapped_column(String(180), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    phone: Mapped[str] = mapped_column(String(48), default="", nullable=False)
    current_company: Mapped[str] = mapped_column(String(140), default="", nullable=False)
    source: Mapped[str] = mapped_column(
        String(48), default="direct", nullable=False
    )  # direct | referral | internal | agency
    resume_url: Mapped[str] = mapped_column(String(512), default="", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)


class HRJobApplication(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "hr_job_applications"
    __table_args__ = (
        UniqueConstraint(
            "organization_id",
            "job_opening_id",
            "candidate_id",
            name="uq_hr_app_org_job_cand",
        ),
        Index("ix_hr_app_org_stage", "organization_id", "stage"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    job_opening_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_job_openings.id", ondelete="CASCADE"),
        nullable=False,
    )
    candidate_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_candidates.id", ondelete="CASCADE"),
        nullable=False,
    )
    stage: Mapped[str] = mapped_column(
        String(24), default="applied", nullable=False
    )  # applied | screening | interview | offer | hired | rejected | withdrawn
    offer_status: Mapped[str] = mapped_column(
        String(24), default="none", nullable=False
    )  # none | draft | extended | accepted | declined
    hiring_decision: Mapped[str] = mapped_column(
        String(24), default="pending", nullable=False
    )  # pending | hire | hold | reject
    decision_notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    decided_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    converted_employee_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_employees.id", ondelete="SET NULL"),
        nullable=True,
    )
    applied_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )

    job_opening: Mapped[HRJobOpening] = relationship()
    candidate: Mapped[HRCandidate] = relationship()


class HRInterview(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "hr_interviews"
    __table_args__ = (Index("ix_hr_int_org_app", "organization_id", "application_id"),)

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    application_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("hr_job_applications.id", ondelete="CASCADE"),
        nullable=False,
    )
    interviewer_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    round_name: Mapped[str] = mapped_column(String(80), nullable=False)
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer, default=45, nullable=False)
    meeting_link: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    status: Mapped[str] = mapped_column(
        String(24), default="scheduled", nullable=False
    )  # scheduled | completed | cancelled | no_show
    rating: Mapped[int | None] = mapped_column(Integer, nullable=True)
    feedback: Mapped[str] = mapped_column(Text, default="", nullable=False)
    recommendation: Mapped[str] = mapped_column(
        String(24), default="pending", nullable=False
    )  # pending | strong_yes | yes | neutral | no

    application: Mapped[HRJobApplication] = relationship()
