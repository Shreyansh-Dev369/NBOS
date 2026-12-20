"""Pydantic schemas for NBOS V2 HRMS module."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

EmploymentType = Literal["full_time", "part_time", "contractor", "intern"]
EmploymentStatus = Literal[
    "active", "probation", "on_leave", "notice_period", "resigned", "terminated"
]
AttendanceStatus = Literal["present", "late", "half_day", "absent", "on_leave", "holiday"]
ApplicationStage = Literal[
    "applied", "screening", "interview", "offer", "hired", "rejected", "withdrawn"
]
OfferStatus = Literal["none", "draft", "extended", "accepted", "declined"]
HiringDecision = Literal["pending", "hire", "hold", "reject"]


class HRDepartmentUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=255)
    cost_center: str | None = Field(default=None, max_length=48)
    parent_department_id: uuid.UUID | None = None
    head_user_id: uuid.UUID | None = None
    is_active: bool | None = None


class HRDepartmentNodeRead(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    description: str
    cost_center: str
    parent_department_id: uuid.UUID | None
    head_user_id: uuid.UUID | None
    is_active: bool
    employee_count: int = 0


class HRTeamCreate(BaseModel):
    code: str = Field(min_length=2, max_length=32)
    name: str = Field(min_length=2, max_length=120)
    department_id: uuid.UUID | None = None
    description: str = Field(default="", max_length=255)
    lead_user_id: uuid.UUID | None = None


class HRTeamRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    code: str
    name: str
    department_id: uuid.UUID | None
    description: str
    lead_user_id: uuid.UUID | None
    is_active: bool
    created_at: datetime


class HRDesignationCreate(BaseModel):
    code: str = Field(min_length=2, max_length=32)
    title: str = Field(min_length=2, max_length=120)
    level: str = Field(default="IC", max_length=32)
    description: str = Field(default="", max_length=255)


class HRDesignationRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    code: str
    title: str
    level: str
    description: str
    is_active: bool
    created_at: datetime


class HREmployeeCreate(BaseModel):
    employee_code: str | None = Field(default=None, max_length=32)
    user_id: uuid.UUID | None = None
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(default="", max_length=100)
    work_email: str = Field(min_length=3, max_length=320)
    work_phone: str = Field(default="", max_length=48)
    job_title: str = Field(default="", max_length=120)
    department_id: uuid.UUID | None = None
    team_id: uuid.UUID | None = None
    designation_id: uuid.UUID | None = None
    manager_employee_id: uuid.UUID | None = None
    employment_type: EmploymentType = "full_time"
    employment_status: EmploymentStatus = "active"
    joining_date: date
    work_location: str = Field(default="", max_length=120)
    timezone: str = Field(default="UTC", max_length=64)
    personal_email: str = Field(default="", max_length=320)
    personal_phone: str = Field(default="", max_length=48)
    date_of_birth: date | None = None
    home_address: str = Field(default="", max_length=1000)
    national_id_masked: str = Field(default="", max_length=64)
    emergency_contact_name: str = Field(default="", max_length=120)
    emergency_contact_phone: str = Field(default="", max_length=48)
    notes: str = Field(default="", max_length=2000)


class HREmployeeUpdate(BaseModel):
    user_id: uuid.UUID | None = None
    first_name: str | None = Field(default=None, min_length=1, max_length=100)
    last_name: str | None = Field(default=None, max_length=100)
    work_phone: str | None = Field(default=None, max_length=48)
    job_title: str | None = Field(default=None, max_length=120)
    department_id: uuid.UUID | None = None
    team_id: uuid.UUID | None = None
    designation_id: uuid.UUID | None = None
    manager_employee_id: uuid.UUID | None = None
    employment_type: EmploymentType | None = None
    employment_status: EmploymentStatus | None = None
    exit_date: date | None = None
    work_location: str | None = Field(default=None, max_length=120)
    timezone: str | None = Field(default=None, max_length=64)
    personal_email: str | None = Field(default=None, max_length=320)
    personal_phone: str | None = Field(default=None, max_length=48)
    date_of_birth: date | None = None
    home_address: str | None = Field(default=None, max_length=1000)
    national_id_masked: str | None = Field(default=None, max_length=64)
    emergency_contact_name: str | None = Field(default=None, max_length=120)
    emergency_contact_phone: str | None = Field(default=None, max_length=48)
    notes: str | None = Field(default=None, max_length=2000)
    effective_date: date | None = None
    change_summary: str = Field(default="", max_length=255)


class HREmployeeRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    user_id: uuid.UUID | None
    employee_code: str
    first_name: str
    last_name: str
    full_name: str
    work_email: str
    work_phone: str
    job_title: str
    department_id: uuid.UUID | None
    department_name: str | None = None
    team_id: uuid.UUID | None
    team_name: str | None = None
    designation_id: uuid.UUID | None
    designation_title: str | None = None
    manager_employee_id: uuid.UUID | None
    manager_name: str | None = None
    employment_type: str
    employment_status: str
    joining_date: date
    exit_date: date | None
    work_location: str
    timezone: str
    sensitive_fields_visible: bool = False
    personal_email: str | None = None
    personal_phone: str | None = None
    date_of_birth: date | None = None
    home_address: str | None = None
    national_id_masked: str | None = None
    emergency_contact_name: str | None = None
    emergency_contact_phone: str | None = None
    notes: str | None = None
    created_at: datetime
    updated_at: datetime


class HREmploymentHistoryRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    event_type: str
    effective_date: date
    summary: str
    previous_value: str
    new_value: str
    actor_user_id: uuid.UUID | None
    created_at: datetime


class HREmployeeDocumentRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    title: str
    category: str
    is_confidential: bool
    filename: str
    mime_type: str
    file_size_bytes: int
    sha256_hex: str
    uploaded_by_user_id: uuid.UUID | None
    created_at: datetime


class HROrgChartNodeRead(BaseModel):
    employee_id: uuid.UUID
    employee_code: str
    full_name: str
    job_title: str
    department_name: str | None
    manager_employee_id: uuid.UUID | None
    employment_status: str


class HROrgChartResponse(BaseModel):
    departments: list[HRDepartmentNodeRead]
    employees: list[HROrgChartNodeRead]


class HRAttendanceCheckInRequest(BaseModel):
    employee_id: uuid.UUID | None = None
    attendance_date: date | None = None
    check_in_at: datetime | None = None
    timezone: str | None = Field(default=None, max_length=64)
    notes: str = Field(default="", max_length=255)


class HRAttendanceCheckOutRequest(BaseModel):
    employee_id: uuid.UUID | None = None
    attendance_date: date | None = None
    check_out_at: datetime | None = None
    break_minutes: int = Field(default=0, ge=0, le=600)
    notes: str = Field(default="", max_length=255)


class HRAttendanceRecordRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    attendance_date: date
    timezone: str
    check_in_at: datetime | None
    check_out_at: datetime | None
    break_minutes: int
    working_hours: Decimal
    status: str
    is_late: bool
    is_early_departure: bool
    source: str
    notes: str


class HRAttendanceCorrectionCreate(BaseModel):
    employee_id: uuid.UUID | None = None
    attendance_date: date
    requested_check_in_at: datetime
    requested_check_out_at: datetime | None = None
    requested_break_minutes: int = Field(default=0, ge=0, le=600)
    reason: str = Field(min_length=4, max_length=1000)


class HRAttendanceCorrectionReview(BaseModel):
    decision: Literal["approve", "reject"]
    review_notes: str = Field(default="", max_length=255)


class HRAttendanceCorrectionRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    attendance_date: date
    requested_check_in_at: datetime
    requested_check_out_at: datetime | None
    requested_break_minutes: int
    reason: str
    status: str
    reviewed_by_user_id: uuid.UUID | None
    reviewed_at: datetime | None
    review_notes: str
    created_at: datetime


class HRLeaveTypeCreate(BaseModel):
    code: str = Field(min_length=2, max_length=32)
    name: str = Field(min_length=2, max_length=100)
    is_paid: bool = True
    requires_approval: bool = True
    default_annual_days: Decimal = Field(default=Decimal("0.00"), ge=0, le=365)
    max_carry_forward_days: Decimal = Field(default=Decimal("0.00"), ge=0, le=365)


class HRLeaveTypeRead(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    is_paid: bool
    requires_approval: bool
    default_annual_days: Decimal
    max_carry_forward_days: Decimal
    is_active: bool


class HRLeavePolicyCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    leave_type_id: uuid.UUID
    employment_type: str = Field(default="all", max_length=32)
    annual_allowance_days: Decimal = Field(ge=0, le=365)
    accrual_frequency: Literal["annual", "monthly", "manual"] = "annual"
    min_notice_days: int = Field(default=0, ge=0, le=90)
    approval_levels: int = Field(default=1, ge=1, le=3)


class HRLeavePolicyRead(BaseModel):
    id: uuid.UUID
    name: str
    leave_type_id: uuid.UUID
    leave_type_name: str
    employment_type: str
    annual_allowance_days: Decimal
    accrual_frequency: str
    min_notice_days: int
    approval_levels: int
    is_active: bool


class HRLeaveBalanceUpsert(BaseModel):
    employee_id: uuid.UUID
    leave_type_id: uuid.UUID
    year: int = Field(ge=2020, le=2100)
    allocated_days: Decimal = Field(ge=0, le=365)
    carried_forward_days: Decimal = Field(default=Decimal("0.00"), ge=0, le=365)


class HRLeaveBalanceRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    leave_type_id: uuid.UUID
    leave_type_code: str
    leave_type_name: str
    year: int
    allocated_days: Decimal
    carried_forward_days: Decimal
    used_days: Decimal
    pending_days: Decimal
    available_days: Decimal


class HRLeaveRequestCreate(BaseModel):
    employee_id: uuid.UUID | None = None
    leave_type_id: uuid.UUID
    start_date: date
    end_date: date
    days_count: Decimal | None = Field(default=None, gt=0, le=365)
    reason: str = Field(default="", max_length=1000)


class HRLeaveDecisionRequest(BaseModel):
    decision: Literal["approve", "reject"]
    rejection_reason: str = Field(default="", max_length=255)


class HRLeaveRequestRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    department_name: str | None
    leave_type_id: uuid.UUID
    leave_type_name: str
    start_date: date
    end_date: date
    days_count: Decimal
    reason: str
    status: str
    approver_user_id: uuid.UUID | None
    rejection_reason: str
    decided_at: datetime | None
    created_at: datetime


class HRJobOpeningCreate(BaseModel):
    code: str | None = Field(default=None, max_length=32)
    title: str = Field(min_length=2, max_length=160)
    department_id: uuid.UUID | None = None
    designation_id: uuid.UUID | None = None
    hiring_manager_employee_id: uuid.UUID | None = None
    employment_type: EmploymentType = "full_time"
    location: str = Field(default="", max_length=120)
    headcount: int = Field(default=1, ge=1, le=500)
    description: str = Field(default="", max_length=4000)
    requirements: str = Field(default="", max_length=4000)
    status: Literal["draft", "open", "on_hold", "closed", "filled"] = "open"
    opened_at: date | None = None
    target_close_date: date | None = None


class HRJobOpeningRead(BaseModel):
    id: uuid.UUID
    code: str
    title: str
    department_id: uuid.UUID | None
    department_name: str | None
    employment_type: str
    location: str
    headcount: int
    description: str
    requirements: str
    status: str
    opened_at: date
    target_close_date: date | None
    application_count: int = 0
    created_at: datetime


class HRCandidateCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=180)
    email: str = Field(min_length=3, max_length=320)
    phone: str = Field(default="", max_length=48)
    current_company: str = Field(default="", max_length=140)
    source: Literal["direct", "referral", "internal", "agency"] = "direct"
    resume_url: str = Field(default="", max_length=512)
    notes: str = Field(default="", max_length=2000)


class HRCandidateRead(BaseModel):
    id: uuid.UUID
    full_name: str
    email: str
    phone: str
    current_company: str
    source: str
    resume_url: str
    notes: str
    created_at: datetime


class HRJobApplicationCreate(BaseModel):
    job_opening_id: uuid.UUID
    candidate_id: uuid.UUID


class HRJobApplicationUpdate(BaseModel):
    stage: ApplicationStage | None = None
    offer_status: OfferStatus | None = None
    hiring_decision: HiringDecision | None = None
    decision_notes: str | None = Field(default=None, max_length=2000)


class HRHireConvertRequest(BaseModel):
    joining_date: date
    department_id: uuid.UUID | None = None
    manager_employee_id: uuid.UUID | None = None
    work_email: str | None = Field(default=None, max_length=320)
    job_title: str | None = Field(default=None, max_length=120)
    employment_type: EmploymentType = "full_time"
    timezone: str = Field(default="UTC", max_length=64)


class HRJobApplicationRead(BaseModel):
    id: uuid.UUID
    job_opening_id: uuid.UUID
    job_title: str
    candidate_id: uuid.UUID
    candidate_name: str
    candidate_email: str
    stage: str
    offer_status: str
    hiring_decision: str
    decision_notes: str
    converted_employee_id: uuid.UUID | None
    applied_at: datetime


class HRInterviewCreate(BaseModel):
    application_id: uuid.UUID
    interviewer_user_id: uuid.UUID | None = None
    round_name: str = Field(min_length=2, max_length=80)
    scheduled_at: datetime
    duration_minutes: int = Field(default=45, ge=15, le=240)
    meeting_link: str = Field(default="", max_length=255)


class HRInterviewFeedbackUpdate(BaseModel):
    status: Literal["scheduled", "completed", "cancelled", "no_show"] = "completed"
    rating: int | None = Field(default=None, ge=1, le=5)
    feedback: str = Field(default="", max_length=2000)
    recommendation: Literal["pending", "strong_yes", "yes", "neutral", "no"] = "pending"


class HRInterviewRead(BaseModel):
    id: uuid.UUID
    application_id: uuid.UUID
    candidate_name: str
    job_title: str
    interviewer_user_id: uuid.UUID | None
    round_name: str
    scheduled_at: datetime
    duration_minutes: int
    meeting_link: str
    status: str
    rating: int | None
    feedback: str
    recommendation: str


class HRMSSummaryRead(BaseModel):
    total_employees: int
    active_employees: int
    probation_employees: int
    on_leave_employees: int
    departments_count: int
    teams_count: int
    pending_attendance_corrections: int
    pending_leave_requests: int
    open_job_openings: int
    total_candidates: int
    active_applications: int
    attendance_today_present: int
    attendance_note: str
    recruitment_note: str
