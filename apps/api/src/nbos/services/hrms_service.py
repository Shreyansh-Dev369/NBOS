"""HRMS service: org structure, employees, PII redaction, docs, attendance, leave, and ATS."""

from __future__ import annotations

import secrets
import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.config import Settings
from nbos.core.errors import AuthorizationError, ConflictError, NotFoundError, ValidationError
from nbos.db.models import (
    ERPDepartment,
    HRAttendanceCorrection,
    HRAttendanceRecord,
    HRCandidate,
    HRDesignation,
    HREmployee,
    HREmployeeDocument,
    HREmploymentHistory,
    HRInterview,
    HRJobApplication,
    HRJobOpening,
    HRLeaveBalance,
    HRLeavePolicy,
    HRLeaveRequest,
    HRLeaveType,
    HRTeam,
)
from nbos.db.repository import TenantContext
from nbos.schemas.hrms import (
    HRAttendanceCheckInRequest,
    HRAttendanceCheckOutRequest,
    HRAttendanceCorrectionCreate,
    HRAttendanceCorrectionRead,
    HRAttendanceCorrectionReview,
    HRAttendanceRecordRead,
    HRCandidateCreate,
    HRDepartmentNodeRead,
    HRDepartmentUpdate,
    HRDesignationCreate,
    HREmployeeCreate,
    HREmployeeDocumentRead,
    HREmployeeRead,
    HREmployeeUpdate,
    HREmploymentHistoryRead,
    HRHireConvertRequest,
    HRInterviewCreate,
    HRInterviewFeedbackUpdate,
    HRInterviewRead,
    HRJobApplicationCreate,
    HRJobApplicationRead,
    HRJobApplicationUpdate,
    HRJobOpeningCreate,
    HRJobOpeningRead,
    HRLeaveBalanceRead,
    HRLeaveBalanceUpsert,
    HRLeaveDecisionRequest,
    HRLeavePolicyCreate,
    HRLeavePolicyRead,
    HRLeaveRequestCreate,
    HRLeaveRequestRead,
    HRLeaveTypeCreate,
    HRMSSummaryRead,
    HROrgChartNodeRead,
    HROrgChartResponse,
    HRTeamCreate,
)
from nbos.services._helpers import (
    as_utc,
    ensure_active_org_member,
    escape_like,
    normalize_optional_email,
    normalize_optional_phone,
    org_today,
    safe_zoneinfo,
)
from nbos.services.audit_service import record_audit_event
from nbos.services.file_storage import read_tenant_file, save_tenant_file
from nbos.services.notification_service import (
    create_notification_if_absent,
    notify_users_with_permission,
)
from nbos.services.workflow_service import dispatch_workflow_event


def _gen_code(prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(3).upper()}"


def _days_decimal(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _compute_hours(
    check_in: datetime | None, check_out: datetime | None, break_min: int
) -> Decimal:
    if check_in is None or check_out is None:
        return Decimal("0.00")
    ci = as_utc(check_in)
    co = as_utc(check_out)
    if ci is None or co is None:
        return Decimal("0.00")
    if co < ci:
        raise ValidationError("Check-out time cannot precede check-in time.")
    total_minutes = Decimal(int((co - ci).total_seconds() // 60)) - Decimal(break_min)
    if total_minutes < Decimal("0"):
        raise ValidationError("Break duration cannot exceed elapsed working time.")
    return (total_minutes / Decimal("60")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def can_view_sensitive_employee(tenant: TenantContext, emp: HREmployee) -> bool:
    if "hr.employees.sensitive.read" in tenant.permissions:
        return True
    return emp.user_id is not None and emp.user_id == tenant.user_id


def to_employee_read(emp: HREmployee, tenant: TenantContext) -> HREmployeeRead:
    show_pii = can_view_sensitive_employee(tenant, emp)
    full_name = f"{emp.first_name} {emp.last_name}".strip()
    return HREmployeeRead(
        id=emp.id,
        organization_id=emp.organization_id,
        user_id=emp.user_id,
        employee_code=emp.employee_code,
        first_name=emp.first_name,
        last_name=emp.last_name,
        full_name=full_name,
        work_email=emp.work_email,
        work_phone=emp.work_phone,
        job_title=emp.job_title,
        department_id=emp.department_id,
        department_name=emp.department.name if emp.department else None,
        team_id=emp.team_id,
        team_name=emp.team.name if emp.team else None,
        designation_id=emp.designation_id,
        designation_title=emp.designation.title if emp.designation else None,
        manager_employee_id=emp.manager_employee_id,
        manager_name=(
            f"{emp.manager.first_name} {emp.manager.last_name}".strip() if emp.manager else None
        ),
        employment_type=emp.employment_type,
        employment_status=emp.employment_status,
        joining_date=emp.joining_date,
        exit_date=emp.exit_date,
        work_location=emp.work_location,
        timezone=emp.timezone,
        sensitive_fields_visible=show_pii,
        personal_email=emp.personal_email if show_pii else None,
        personal_phone=emp.personal_phone if show_pii else None,
        date_of_birth=emp.date_of_birth if show_pii else None,
        home_address=emp.home_address if show_pii else None,
        national_id_masked=emp.national_id_masked if show_pii else None,
        emergency_contact_name=emp.emergency_contact_name if show_pii else None,
        emergency_contact_phone=emp.emergency_contact_phone if show_pii else None,
        notes=emp.notes if show_pii else None,
        created_at=emp.created_at,
        updated_at=emp.updated_at,
    )


async def _get_dept(session: AsyncSession, org_id: uuid.UUID, dept_id: uuid.UUID) -> ERPDepartment:
    dept = (
        await session.execute(
            select(ERPDepartment).where(
                ERPDepartment.id == dept_id,
                ERPDepartment.organization_id == org_id,
            )
        )
    ).scalar_one_or_none()
    if dept is None:
        raise ValidationError("Selected department does not belong to this organization.")
    return dept


async def _get_employee_loaded(
    session: AsyncSession, org_id: uuid.UUID, employee_id: uuid.UUID
) -> HREmployee:
    emp = (
        await session.execute(
            select(HREmployee)
            .where(HREmployee.id == employee_id, HREmployee.organization_id == org_id)
            .options(
                selectinload(HREmployee.department),
                selectinload(HREmployee.team),
                selectinload(HREmployee.designation),
                selectinload(HREmployee.manager),
            )
        )
    ).scalar_one_or_none()
    if emp is None:
        raise NotFoundError("Employee was not found in this organization.")
    return emp


async def _resolve_target_employee_for_self_or_admin(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    employee_id: uuid.UUID | None,
    elevated_permission: str,
) -> HREmployee:
    if employee_id is None:
        emp = (
            await session.execute(
                select(HREmployee)
                .where(
                    HREmployee.organization_id == tenant.organization_id,
                    HREmployee.user_id == tenant.user_id,
                )
                .options(
                    selectinload(HREmployee.department),
                    selectinload(HREmployee.team),
                    selectinload(HREmployee.designation),
                    selectinload(HREmployee.manager),
                )
            )
        ).scalar_one_or_none()
        if emp is None:
            raise ValidationError(
                "No employee profile is linked to your account. "
                "Specify employee_id or link your profile."
            )
        return emp
    emp = await _get_employee_loaded(session, tenant.organization_id, employee_id)
    if emp.user_id != tenant.user_id and elevated_permission not in tenant.permissions:
        raise AuthorizationError("You may only submit this request for your own employee profile.")
    return emp


async def _ensure_no_manager_cycle(
    session: AsyncSession,
    *,
    org_id: uuid.UUID,
    employee_id: uuid.UUID,
    manager_id: uuid.UUID | None,
) -> None:
    if manager_id is None:
        return
    if manager_id == employee_id:
        raise ValidationError("An employee cannot report to themselves.")
    seen = {employee_id}
    curr: uuid.UUID | None = manager_id
    while curr is not None:
        if curr in seen:
            raise ValidationError("Reporting hierarchy cannot contain a cycle.")
        seen.add(curr)
        curr = (
            await session.execute(
                select(HREmployee.manager_employee_id).where(
                    HREmployee.id == curr,
                    HREmployee.organization_id == org_id,
                )
            )
        ).scalar_one_or_none()


# ---- Summary ----


async def get_hrms_summary(session: AsyncSession, *, tenant: TenantContext) -> HRMSSummaryRead:
    org_id = tenant.organization_id
    today = org_today(tenant.organization_timezone)
    total_emp = int(
        (
            await session.execute(
                select(func.count(HREmployee.id)).where(HREmployee.organization_id == org_id)
            )
        ).scalar_one()
    )
    status_rows = (
        await session.execute(
            select(HREmployee.employment_status, func.count(HREmployee.id))
            .where(HREmployee.organization_id == org_id)
            .group_by(HREmployee.employment_status)
        )
    ).all()
    by_status = {str(s): int(c) for s, c in status_rows}
    dept_cnt = int(
        (
            await session.execute(
                select(func.count(ERPDepartment.id)).where(ERPDepartment.organization_id == org_id)
            )
        ).scalar_one()
    )
    team_cnt = int(
        (
            await session.execute(
                select(func.count(HRTeam.id)).where(HRTeam.organization_id == org_id)
            )
        ).scalar_one()
    )
    pending_corr = int(
        (
            await session.execute(
                select(func.count(HRAttendanceCorrection.id)).where(
                    HRAttendanceCorrection.organization_id == org_id,
                    HRAttendanceCorrection.status == "pending",
                )
            )
        ).scalar_one()
    )
    pending_leave = int(
        (
            await session.execute(
                select(func.count(HRLeaveRequest.id)).where(
                    HRLeaveRequest.organization_id == org_id,
                    HRLeaveRequest.status == "pending",
                )
            )
        ).scalar_one()
    )
    open_jobs = int(
        (
            await session.execute(
                select(func.count(HRJobOpening.id)).where(
                    HRJobOpening.organization_id == org_id,
                    HRJobOpening.status == "open",
                )
            )
        ).scalar_one()
    )
    total_cands = int(
        (
            await session.execute(
                select(func.count(HRCandidate.id)).where(HRCandidate.organization_id == org_id)
            )
        ).scalar_one()
    )
    active_apps = int(
        (
            await session.execute(
                select(func.count(HRJobApplication.id)).where(
                    HRJobApplication.organization_id == org_id,
                    HRJobApplication.stage.notin_(["hired", "rejected", "withdrawn"]),
                )
            )
        ).scalar_one()
    )
    present_today = int(
        (
            await session.execute(
                select(func.count(HRAttendanceRecord.id)).where(
                    HRAttendanceRecord.organization_id == org_id,
                    HRAttendanceRecord.attendance_date == today,
                    HRAttendanceRecord.status.in_(["present", "late", "half_day"]),
                )
            )
        ).scalar_one()
    )
    return HRMSSummaryRead(
        total_employees=total_emp,
        active_employees=by_status.get("active", 0),
        probation_employees=by_status.get("probation", 0),
        on_leave_employees=by_status.get("on_leave", 0),
        departments_count=dept_cnt,
        teams_count=team_cnt,
        pending_attendance_corrections=pending_corr,
        pending_leave_requests=pending_leave,
        open_job_openings=open_jobs,
        total_candidates=total_cands,
        active_applications=active_apps,
        attendance_today_present=present_today,
        attendance_note=(
            "Manual web check-in/out & manager-approved corrections only "
            "(no GPS or biometric hardware integration connected)."
        ),
        recruitment_note=(
            "Internal applicant tracking only (no external job-board sync connected)."
        ),
    )


# ---- Org Structure (Departments, Teams, Designations, Org Chart) ----


async def update_department_hierarchy(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    department_id: uuid.UUID,
    payload: HRDepartmentUpdate,
    ip_address: str,
) -> ERPDepartment:
    dept = await _get_dept(session, tenant.organization_id, department_id)
    if "parent_department_id" in payload.model_fields_set:
        pid = payload.parent_department_id
        if pid is not None:
            if pid == dept.id:
                raise ValidationError("A department cannot be its own parent.")
            await _get_dept(session, tenant.organization_id, pid)
        dept.parent_department_id = pid
    if "head_user_id" in payload.model_fields_set:
        if payload.head_user_id is not None:
            await ensure_active_org_member(
                session, organization_id=tenant.organization_id, user_id=payload.head_user_id
            )
        dept.head_user_id = payload.head_user_id
    if payload.name is not None:
        dept.name = payload.name.strip()
    if payload.description is not None:
        dept.description = payload.description.strip()
    if payload.cost_center is not None:
        dept.cost_center = payload.cost_center.strip()
    if payload.is_active is not None:
        dept.is_active = payload.is_active
    await record_audit_event(
        session,
        action="hr.department.update",
        entity_type="erp_department",
        entity_id=str(dept.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"code": dept.code, "name": dept.name},
    )
    await session.commit()
    await session.refresh(dept)
    return dept


async def list_teams(session: AsyncSession, *, tenant: TenantContext) -> list[HRTeam]:
    rows = (
        (
            await session.execute(
                select(HRTeam)
                .where(HRTeam.organization_id == tenant.organization_id)
                .order_by(HRTeam.name.asc())
            )
        )
        .scalars()
        .all()
    )
    return list(rows)


async def create_team(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: HRTeamCreate,
    ip_address: str,
) -> HRTeam:
    code = payload.code.strip().upper()
    existing = (
        await session.execute(
            select(HRTeam.id).where(
                HRTeam.organization_id == tenant.organization_id, HRTeam.code == code
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError(f"Team code '{code}' already exists.")
    if payload.department_id is not None:
        await _get_dept(session, tenant.organization_id, payload.department_id)
    if payload.lead_user_id is not None:
        await ensure_active_org_member(
            session, organization_id=tenant.organization_id, user_id=payload.lead_user_id
        )
    team = HRTeam(
        organization_id=tenant.organization_id,
        department_id=payload.department_id,
        code=code,
        name=payload.name.strip(),
        description=payload.description.strip(),
        lead_user_id=payload.lead_user_id,
    )
    session.add(team)
    await session.flush()
    await record_audit_event(
        session,
        action="hr.team.create",
        entity_type="hr_team",
        entity_id=str(team.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"code": team.code, "name": team.name},
    )
    await session.commit()
    await session.refresh(team)
    return team


async def list_designations(session: AsyncSession, *, tenant: TenantContext) -> list[HRDesignation]:
    rows = (
        (
            await session.execute(
                select(HRDesignation)
                .where(HRDesignation.organization_id == tenant.organization_id)
                .order_by(HRDesignation.title.asc())
            )
        )
        .scalars()
        .all()
    )
    return list(rows)


async def create_designation(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: HRDesignationCreate,
    ip_address: str,
) -> HRDesignation:
    code = payload.code.strip().upper()
    existing = (
        await session.execute(
            select(HRDesignation.id).where(
                HRDesignation.organization_id == tenant.organization_id,
                HRDesignation.code == code,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError(f"Designation code '{code}' already exists.")
    desig = HRDesignation(
        organization_id=tenant.organization_id,
        code=code,
        title=payload.title.strip(),
        level=payload.level.strip(),
        description=payload.description.strip(),
    )
    session.add(desig)
    await session.flush()
    await record_audit_event(
        session,
        action="hr.designation.create",
        entity_type="hr_designation",
        entity_id=str(desig.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"code": desig.code, "title": desig.title},
    )
    await session.commit()
    await session.refresh(desig)
    return desig


async def get_org_chart(session: AsyncSession, *, tenant: TenantContext) -> HROrgChartResponse:
    org_id = tenant.organization_id
    depts = (
        (
            await session.execute(
                select(ERPDepartment)
                .where(ERPDepartment.organization_id == org_id)
                .order_by(ERPDepartment.name.asc())
            )
        )
        .scalars()
        .all()
    )
    emp_counts_raw = (
        await session.execute(
            select(HREmployee.department_id, func.count(HREmployee.id))
            .where(
                HREmployee.organization_id == org_id,
                HREmployee.employment_status.notin_(["resigned", "terminated"]),
            )
            .group_by(HREmployee.department_id)
        )
    ).all()
    emp_counts = {dept_id: int(cnt) for dept_id, cnt in emp_counts_raw}
    emps = (
        (
            await session.execute(
                select(HREmployee)
                .where(HREmployee.organization_id == org_id)
                .options(selectinload(HREmployee.department))
                .order_by(HREmployee.first_name.asc())
            )
        )
        .scalars()
        .all()
    )
    return HROrgChartResponse(
        departments=[
            HRDepartmentNodeRead(
                id=d.id,
                code=d.code,
                name=d.name,
                description=d.description,
                cost_center=d.cost_center,
                parent_department_id=d.parent_department_id,
                head_user_id=d.head_user_id,
                is_active=d.is_active,
                employee_count=emp_counts.get(d.id, 0),
            )
            for d in depts
        ],
        employees=[
            HROrgChartNodeRead(
                employee_id=e.id,
                employee_code=e.employee_code,
                full_name=f"{e.first_name} {e.last_name}".strip(),
                job_title=e.job_title,
                department_name=e.department.name if e.department else None,
                manager_employee_id=e.manager_employee_id,
                employment_status=e.employment_status,
            )
            for e in emps
        ],
    )


# ---- Employees ----


async def list_employees(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    search: str | None = None,
    department_id: uuid.UUID | None = None,
    status: str | None = None,
    limit: int = 100,
    offset: int = 0,
) -> tuple[list[HREmployeeRead], int]:
    filters = [HREmployee.organization_id == tenant.organization_id]
    if department_id is not None:
        filters.append(HREmployee.department_id == department_id)
    if status:
        filters.append(HREmployee.employment_status == status)
    if search and search.strip():
        pat = f"%{escape_like(search.strip())}%"
        filters.append(
            or_(
                HREmployee.first_name.ilike(pat, escape="\\"),
                HREmployee.last_name.ilike(pat, escape="\\"),
                HREmployee.employee_code.ilike(pat, escape="\\"),
                HREmployee.job_title.ilike(pat, escape="\\"),
                HREmployee.work_email.ilike(pat, escape="\\"),
            )
        )
    total = int(
        (await session.execute(select(func.count(HREmployee.id)).where(*filters))).scalar_one()
    )
    rows = (
        (
            await session.execute(
                select(HREmployee)
                .where(*filters)
                .options(
                    selectinload(HREmployee.department),
                    selectinload(HREmployee.team),
                    selectinload(HREmployee.designation),
                    selectinload(HREmployee.manager),
                )
                .order_by(HREmployee.employee_code.asc())
                .limit(limit)
                .offset(offset)
            )
        )
        .scalars()
        .all()
    )
    return [to_employee_read(e, tenant) for e in rows], total


async def create_employee(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: HREmployeeCreate,
    ip_address: str,
    hired_from_application_id: uuid.UUID | None = None,
    commit: bool = True,
) -> HREmployeeRead:
    org_id = tenant.organization_id
    code = (payload.employee_code or _gen_code("EMP")).strip().upper()
    dup = (
        await session.execute(
            select(HREmployee.id).where(
                HREmployee.organization_id == org_id,
                HREmployee.employee_code == code,
            )
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError(f"Employee code '{code}' already exists.")
    if payload.user_id is not None:
        await ensure_active_org_member(session, organization_id=org_id, user_id=payload.user_id)
    if payload.department_id is not None:
        await _get_dept(session, org_id, payload.department_id)
    if payload.team_id is not None:
        team = (
            await session.execute(
                select(HRTeam.id).where(
                    HRTeam.id == payload.team_id, HRTeam.organization_id == org_id
                )
            )
        ).scalar_one_or_none()
        if team is None:
            raise ValidationError("Selected team does not belong to this organization.")
    if payload.designation_id is not None:
        desig = (
            await session.execute(
                select(HRDesignation.id).where(
                    HRDesignation.id == payload.designation_id,
                    HRDesignation.organization_id == org_id,
                )
            )
        ).scalar_one_or_none()
        if desig is None:
            raise ValidationError("Selected designation does not belong to this organization.")
    if payload.manager_employee_id is not None:
        await _get_employee_loaded(session, org_id, payload.manager_employee_id)

    work_email = normalize_optional_email(payload.work_email)
    if not work_email:
        raise ValidationError("Provide a valid work email address.")

    emp = HREmployee(
        organization_id=org_id,
        user_id=payload.user_id,
        employee_code=code,
        first_name=payload.first_name.strip(),
        last_name=payload.last_name.strip(),
        work_email=work_email,
        work_phone=normalize_optional_phone(payload.work_phone),
        job_title=payload.job_title.strip(),
        department_id=payload.department_id,
        team_id=payload.team_id,
        designation_id=payload.designation_id,
        manager_employee_id=payload.manager_employee_id,
        employment_type=payload.employment_type,
        employment_status=payload.employment_status,
        joining_date=payload.joining_date,
        work_location=payload.work_location.strip(),
        timezone=payload.timezone.strip() or tenant.organization_timezone,
        personal_email=normalize_optional_email(payload.personal_email),
        personal_phone=normalize_optional_phone(payload.personal_phone),
        date_of_birth=payload.date_of_birth,
        home_address=payload.home_address.strip(),
        national_id_masked=payload.national_id_masked.strip(),
        emergency_contact_name=payload.emergency_contact_name.strip(),
        emergency_contact_phone=normalize_optional_phone(payload.emergency_contact_phone),
        hired_from_application_id=hired_from_application_id,
        notes=payload.notes.strip(),
    )
    session.add(emp)
    await session.flush()

    session.add(
        HREmploymentHistory(
            organization_id=org_id,
            employee_id=emp.id,
            event_type="hired",
            effective_date=emp.joining_date,
            summary=f"Employee onboarded ({emp.employment_type})",
            new_value=emp.employment_status,
            actor_user_id=tenant.user_id,
        )
    )
    await record_audit_event(
        session,
        action="hr.employee.create",
        entity_type="hr_employee",
        entity_id=str(emp.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"employee_code": emp.employee_code, "employment_status": emp.employment_status},
    )
    await dispatch_workflow_event(
        session,
        organization_id=org_id,
        event_type="hr.employee.created",
        event_id=str(emp.id),
        payload={
            "employee_id": str(emp.id),
            "employee_code": emp.employee_code,
            "employment_status": emp.employment_status,
        },
        tenant=tenant,
    )
    if commit:
        await session.commit()
    loaded = await _get_employee_loaded(session, org_id, emp.id)
    return to_employee_read(loaded, tenant)


async def get_employee_detail(
    session: AsyncSession, *, tenant: TenantContext, employee_id: uuid.UUID
) -> HREmployeeRead:
    emp = await _get_employee_loaded(session, tenant.organization_id, employee_id)
    return to_employee_read(emp, tenant)


async def update_employee(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    employee_id: uuid.UUID,
    payload: HREmployeeUpdate,
    ip_address: str,
) -> HREmployeeRead:
    org_id = tenant.organization_id
    emp = await _get_employee_loaded(session, org_id, employee_id)
    eff = payload.effective_date or org_today(tenant.organization_timezone)
    fields = payload.model_fields_set

    if "manager_employee_id" in fields:
        if payload.manager_employee_id is not None:
            await _get_employee_loaded(session, org_id, payload.manager_employee_id)
            await _ensure_no_manager_cycle(
                session,
                org_id=org_id,
                employee_id=emp.id,
                manager_id=payload.manager_employee_id,
            )
        if emp.manager_employee_id != payload.manager_employee_id:
            session.add(
                HREmploymentHistory(
                    organization_id=org_id,
                    employee_id=emp.id,
                    event_type="manager_change",
                    effective_date=eff,
                    summary=payload.change_summary or "Reporting manager updated",
                    previous_value=str(emp.manager_employee_id or ""),
                    new_value=str(payload.manager_employee_id or ""),
                    actor_user_id=tenant.user_id,
                )
            )
        emp.manager_employee_id = payload.manager_employee_id

    if "department_id" in fields:
        if payload.department_id is not None:
            await _get_dept(session, org_id, payload.department_id)
        if emp.department_id != payload.department_id:
            session.add(
                HREmploymentHistory(
                    organization_id=org_id,
                    employee_id=emp.id,
                    event_type="transfer",
                    effective_date=eff,
                    summary=payload.change_summary or "Department transfer",
                    previous_value=str(emp.department_id or ""),
                    new_value=str(payload.department_id or ""),
                    actor_user_id=tenant.user_id,
                )
            )
        emp.department_id = payload.department_id

    if "employment_status" in fields and payload.employment_status is not None:
        if emp.employment_status != payload.employment_status:
            event_type = (
                "exit"
                if payload.employment_status in {"resigned", "terminated"}
                else "status_change"
            )
            session.add(
                HREmploymentHistory(
                    organization_id=org_id,
                    employee_id=emp.id,
                    event_type=event_type,
                    effective_date=payload.exit_date or eff,
                    summary=payload.change_summary
                    or f"Status changed to {payload.employment_status}",
                    previous_value=emp.employment_status,
                    new_value=payload.employment_status,
                    actor_user_id=tenant.user_id,
                )
            )
        emp.employment_status = payload.employment_status

    if "user_id" in fields:
        if payload.user_id is not None:
            await ensure_active_org_member(session, organization_id=org_id, user_id=payload.user_id)
        emp.user_id = payload.user_id
    if "team_id" in fields:
        if payload.team_id is not None:
            ok = (
                await session.execute(
                    select(HRTeam.id).where(
                        HRTeam.id == payload.team_id, HRTeam.organization_id == org_id
                    )
                )
            ).scalar_one_or_none()
            if ok is None:
                raise ValidationError("Selected team does not belong to this organization.")
        emp.team_id = payload.team_id
    if "designation_id" in fields:
        if payload.designation_id is not None:
            ok = (
                await session.execute(
                    select(HRDesignation.id).where(
                        HRDesignation.id == payload.designation_id,
                        HRDesignation.organization_id == org_id,
                    )
                )
            ).scalar_one_or_none()
            if ok is None:
                raise ValidationError("Selected designation does not belong to this organization.")
        if emp.designation_id != payload.designation_id:
            session.add(
                HREmploymentHistory(
                    organization_id=org_id,
                    employee_id=emp.id,
                    event_type="promotion",
                    effective_date=eff,
                    summary=payload.change_summary or "Designation updated",
                    previous_value=str(emp.designation_id or ""),
                    new_value=str(payload.designation_id or ""),
                    actor_user_id=tenant.user_id,
                )
            )
        emp.designation_id = payload.designation_id

    for attr in ("first_name", "last_name", "job_title", "work_location", "timezone", "notes"):
        if attr in fields and getattr(payload, attr) is not None:
            setattr(emp, attr, str(getattr(payload, attr)).strip())
    if "work_phone" in fields and payload.work_phone is not None:
        emp.work_phone = normalize_optional_phone(payload.work_phone)
    if "employment_type" in fields and payload.employment_type is not None:
        emp.employment_type = payload.employment_type
    if "exit_date" in fields:
        emp.exit_date = payload.exit_date

    # Sensitive fields only writable if caller holds hr.employees.sensitive.read
    pii_fields = {
        "personal_email",
        "personal_phone",
        "date_of_birth",
        "home_address",
        "national_id_masked",
        "emergency_contact_name",
        "emergency_contact_phone",
    }
    if pii_fields & fields and "hr.employees.sensitive.read" not in tenant.permissions:
        raise AuthorizationError("Sensitive employee fields require hr.employees.sensitive.read.")
    if "personal_email" in fields and payload.personal_email is not None:
        emp.personal_email = normalize_optional_email(payload.personal_email)
    if "personal_phone" in fields and payload.personal_phone is not None:
        emp.personal_phone = normalize_optional_phone(payload.personal_phone)
    if "date_of_birth" in fields:
        emp.date_of_birth = payload.date_of_birth
    if "home_address" in fields and payload.home_address is not None:
        emp.home_address = payload.home_address.strip()
    if "national_id_masked" in fields and payload.national_id_masked is not None:
        emp.national_id_masked = payload.national_id_masked.strip()
    if "emergency_contact_name" in fields and payload.emergency_contact_name is not None:
        emp.emergency_contact_name = payload.emergency_contact_name.strip()
    if "emergency_contact_phone" in fields and payload.emergency_contact_phone is not None:
        emp.emergency_contact_phone = normalize_optional_phone(payload.emergency_contact_phone)

    await record_audit_event(
        session,
        action="hr.employee.update",
        entity_type="hr_employee",
        entity_id=str(emp.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"employee_code": emp.employee_code, "employment_status": emp.employment_status},
    )
    await session.commit()
    loaded = await _get_employee_loaded(session, org_id, emp.id)
    return to_employee_read(loaded, tenant)


async def list_employee_history(
    session: AsyncSession, *, tenant: TenantContext, employee_id: uuid.UUID
) -> list[HREmploymentHistoryRead]:
    await _get_employee_loaded(session, tenant.organization_id, employee_id)
    rows = (
        (
            await session.execute(
                select(HREmploymentHistory)
                .where(
                    HREmploymentHistory.organization_id == tenant.organization_id,
                    HREmploymentHistory.employee_id == employee_id,
                )
                .order_by(
                    HREmploymentHistory.effective_date.desc(), HREmploymentHistory.created_at.desc()
                )
            )
        )
        .scalars()
        .all()
    )
    return [
        HREmploymentHistoryRead(
            id=r.id,
            employee_id=r.employee_id,
            event_type=r.event_type,
            effective_date=r.effective_date,
            summary=r.summary,
            previous_value=r.previous_value,
            new_value=r.new_value,
            actor_user_id=r.actor_user_id,
            created_at=r.created_at,
        )
        for r in rows
    ]


# ---- Employee Documents ----


async def upload_employee_document(
    session: AsyncSession,
    *,
    settings: Settings,
    tenant: TenantContext,
    employee_id: uuid.UUID,
    title: str,
    category: str,
    is_confidential: bool,
    filename: str,
    content_type: str | None,
    payload: bytes,
    ip_address: str,
) -> HREmployeeDocumentRead:
    await _get_employee_loaded(session, tenant.organization_id, employee_id)
    stored = save_tenant_file(
        settings=settings,
        organization_id=tenant.organization_id,
        namespace="hr_documents",
        original_filename=filename,
        content_type=content_type,
        payload=payload,
    )
    doc = HREmployeeDocument(
        organization_id=tenant.organization_id,
        employee_id=employee_id,
        title=title.strip() or stored.safe_filename,
        category=category.strip() or "general",
        is_confidential=is_confidential,
        filename=stored.safe_filename,
        mime_type=stored.mime_type,
        file_size_bytes=stored.size_bytes,
        sha256_hex=stored.sha256_hex,
        storage_key=stored.storage_key,
        uploaded_by_user_id=tenant.user_id,
    )
    session.add(doc)
    await session.flush()
    await record_audit_event(
        session,
        action="hr.document.upload",
        entity_type="hr_employee_document",
        entity_id=str(doc.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"employee_id": str(employee_id), "category": doc.category},
    )
    await session.commit()
    await session.refresh(doc)
    return HREmployeeDocumentRead(
        id=doc.id,
        employee_id=doc.employee_id,
        title=doc.title,
        category=doc.category,
        is_confidential=doc.is_confidential,
        filename=doc.filename,
        mime_type=doc.mime_type,
        file_size_bytes=doc.file_size_bytes,
        sha256_hex=doc.sha256_hex,
        uploaded_by_user_id=doc.uploaded_by_user_id,
        created_at=doc.created_at,
    )


async def list_employee_documents(
    session: AsyncSession, *, tenant: TenantContext, employee_id: uuid.UUID
) -> list[HREmployeeDocumentRead]:
    emp = await _get_employee_loaded(session, tenant.organization_id, employee_id)
    can_conf = can_view_sensitive_employee(tenant, emp)
    stmt = select(HREmployeeDocument).where(
        HREmployeeDocument.organization_id == tenant.organization_id,
        HREmployeeDocument.employee_id == employee_id,
    )
    if not can_conf:
        stmt = stmt.where(HREmployeeDocument.is_confidential.is_(False))
    rows = (
        (await session.execute(stmt.order_by(HREmployeeDocument.created_at.desc()))).scalars().all()
    )
    return [
        HREmployeeDocumentRead(
            id=d.id,
            employee_id=d.employee_id,
            title=d.title,
            category=d.category,
            is_confidential=d.is_confidential,
            filename=d.filename,
            mime_type=d.mime_type,
            file_size_bytes=d.file_size_bytes,
            sha256_hex=d.sha256_hex,
            uploaded_by_user_id=d.uploaded_by_user_id,
            created_at=d.created_at,
        )
        for d in rows
    ]


async def download_employee_document(
    session: AsyncSession,
    *,
    settings: Settings,
    tenant: TenantContext,
    document_id: uuid.UUID,
) -> tuple[HREmployeeDocument, bytes]:
    doc = (
        await session.execute(
            select(HREmployeeDocument).where(
                HREmployeeDocument.id == document_id,
                HREmployeeDocument.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if doc is None:
        raise NotFoundError("Employee document was not found.")
    emp = await _get_employee_loaded(session, tenant.organization_id, doc.employee_id)
    if doc.is_confidential and not can_view_sensitive_employee(tenant, emp):
        raise AuthorizationError("Confidential employee document access denied.")
    data = read_tenant_file(
        settings=settings,
        organization_id=tenant.organization_id,
        storage_key=doc.storage_key,
    )
    return doc, data


# ---- Attendance ----


async def attendance_check_in(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: HRAttendanceCheckInRequest,
    ip_address: str,
) -> HRAttendanceRecordRead:
    emp = await _resolve_target_employee_for_self_or_admin(
        session,
        tenant=tenant,
        employee_id=payload.employee_id,
        elevated_permission="hr.attendance.approve",
    )
    tz_name = (payload.timezone or emp.timezone or tenant.organization_timezone or "UTC").strip()
    tz = safe_zoneinfo(tz_name)
    ci_time = as_utc(payload.check_in_at) or datetime.now(UTC)
    att_date = payload.attendance_date or ci_time.astimezone(tz).date()

    dup = (
        await session.execute(
            select(HRAttendanceRecord.id).where(
                HRAttendanceRecord.organization_id == tenant.organization_id,
                HRAttendanceRecord.employee_id == emp.id,
                HRAttendanceRecord.attendance_date == att_date,
            )
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError(f"Attendance record already exists for {att_date.isoformat()}.")

    local_ci = ci_time.astimezone(tz)
    is_late = (local_ci.hour, local_ci.minute) > (9, 15)
    rec = HRAttendanceRecord(
        organization_id=tenant.organization_id,
        employee_id=emp.id,
        attendance_date=att_date,
        timezone=tz_name,
        check_in_at=ci_time,
        status="late" if is_late else "present",
        is_late=is_late,
        source="manual_web",
        notes=payload.notes.strip(),
    )
    session.add(rec)
    await session.flush()
    await record_audit_event(
        session,
        action="hr.attendance.check_in",
        entity_type="hr_attendance",
        entity_id=str(rec.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"employee_id": str(emp.id), "date": att_date.isoformat(), "timezone": tz_name},
    )
    await session.commit()
    return _att_to_read(rec, emp)


async def attendance_check_out(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: HRAttendanceCheckOutRequest,
    ip_address: str,
) -> HRAttendanceRecordRead:
    emp = await _resolve_target_employee_for_self_or_admin(
        session,
        tenant=tenant,
        employee_id=payload.employee_id,
        elevated_permission="hr.attendance.approve",
    )
    tz = safe_zoneinfo(emp.timezone or tenant.organization_timezone)
    co_time = as_utc(payload.check_out_at) or datetime.now(UTC)
    att_date = payload.attendance_date or co_time.astimezone(tz).date()
    rec = (
        await session.execute(
            select(HRAttendanceRecord).where(
                HRAttendanceRecord.organization_id == tenant.organization_id,
                HRAttendanceRecord.employee_id == emp.id,
                HRAttendanceRecord.attendance_date == att_date,
            )
        )
    ).scalar_one_or_none()
    if rec is None:
        raise NotFoundError(f"No check-in found for {att_date.isoformat()}.")
    if rec.check_out_at is not None:
        raise ConflictError(f"Already checked out for {att_date.isoformat()}.")
    hours = _compute_hours(rec.check_in_at, co_time, payload.break_minutes)
    rec.check_out_at = co_time
    rec.break_minutes = payload.break_minutes
    rec.working_hours = hours
    rec.is_early_departure = hours < Decimal("7.50")
    if hours < Decimal("4.50"):
        rec.status = "half_day"
    if payload.notes:
        rec.notes = payload.notes.strip()
    await record_audit_event(
        session,
        action="hr.attendance.check_out",
        entity_type="hr_attendance",
        entity_id=str(rec.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"employee_id": str(emp.id), "date": att_date.isoformat(), "hours": str(hours)},
    )
    await session.commit()
    return _att_to_read(rec, emp)


def _att_to_read(rec: HRAttendanceRecord, emp: HREmployee) -> HRAttendanceRecordRead:
    return HRAttendanceRecordRead(
        id=rec.id,
        employee_id=rec.employee_id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip(),
        employee_code=emp.employee_code,
        attendance_date=rec.attendance_date,
        timezone=rec.timezone,
        check_in_at=rec.check_in_at,
        check_out_at=rec.check_out_at,
        break_minutes=rec.break_minutes,
        working_hours=rec.working_hours,
        status=rec.status,
        is_late=rec.is_late,
        is_early_departure=rec.is_early_departure,
        source=rec.source,
        notes=rec.notes,
    )


async def list_attendance(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    employee_id: uuid.UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = 100,
) -> list[HRAttendanceRecordRead]:
    filters = [HRAttendanceRecord.organization_id == tenant.organization_id]
    if "hr.attendance.read" not in tenant.permissions:
        # Self-service only
        own_emp = (
            await session.execute(
                select(HREmployee.id).where(
                    HREmployee.organization_id == tenant.organization_id,
                    HREmployee.user_id == tenant.user_id,
                )
            )
        ).scalar_one_or_none()
        if own_emp is None:
            return []
        filters.append(HRAttendanceRecord.employee_id == own_emp)
    elif employee_id is not None:
        filters.append(HRAttendanceRecord.employee_id == employee_id)
    if date_from is not None:
        filters.append(HRAttendanceRecord.attendance_date >= date_from)
    if date_to is not None:
        filters.append(HRAttendanceRecord.attendance_date <= date_to)
    rows = (
        (
            await session.execute(
                select(HRAttendanceRecord)
                .where(*filters)
                .options(selectinload(HRAttendanceRecord.employee))
                .order_by(HRAttendanceRecord.attendance_date.desc())
                .limit(limit)
            )
        )
        .scalars()
        .all()
    )
    return [_att_to_read(r, r.employee) for r in rows]


async def create_attendance_correction(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: HRAttendanceCorrectionCreate,
    ip_address: str,
) -> HRAttendanceCorrectionRead:
    emp = await _resolve_target_employee_for_self_or_admin(
        session,
        tenant=tenant,
        employee_id=payload.employee_id,
        elevated_permission="hr.attendance.approve",
    )
    if payload.requested_check_out_at is not None:
        _compute_hours(
            payload.requested_check_in_at,
            payload.requested_check_out_at,
            payload.requested_break_minutes,
        )
    existing = (
        await session.execute(
            select(HRAttendanceRecord.id).where(
                HRAttendanceRecord.organization_id == tenant.organization_id,
                HRAttendanceRecord.employee_id == emp.id,
                HRAttendanceRecord.attendance_date == payload.attendance_date,
            )
        )
    ).scalar_one_or_none()
    corr = HRAttendanceCorrection(
        organization_id=tenant.organization_id,
        attendance_record_id=existing,
        employee_id=emp.id,
        attendance_date=payload.attendance_date,
        requested_check_in_at=as_utc(payload.requested_check_in_at) or datetime.now(UTC),
        requested_check_out_at=as_utc(payload.requested_check_out_at),
        requested_break_minutes=payload.requested_break_minutes,
        reason=payload.reason.strip(),
        status="pending",
    )
    session.add(corr)
    await session.flush()
    await notify_users_with_permission(
        session,
        organization_id=tenant.organization_id,
        permission_code="hr.attendance.approve",
        exclude_user_id=tenant.user_id,
        category="hrms",
        title=f"Attendance correction requested: {emp.employee_code}",
        body=f"Date: {payload.attendance_date.isoformat()}",
        action_url="/app/hrms",
    )
    await record_audit_event(
        session,
        action="hr.attendance_correction.create",
        entity_type="hr_attendance_correction",
        entity_id=str(corr.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"employee_id": str(emp.id), "date": payload.attendance_date.isoformat()},
    )
    await session.commit()
    return _corr_to_read(corr, emp)


def _corr_to_read(c: HRAttendanceCorrection, emp: HREmployee) -> HRAttendanceCorrectionRead:
    return HRAttendanceCorrectionRead(
        id=c.id,
        employee_id=c.employee_id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip(),
        attendance_date=c.attendance_date,
        requested_check_in_at=c.requested_check_in_at,
        requested_check_out_at=c.requested_check_out_at,
        requested_break_minutes=c.requested_break_minutes,
        reason=c.reason,
        status=c.status,
        reviewed_by_user_id=c.reviewed_by_user_id,
        reviewed_at=c.reviewed_at,
        review_notes=c.review_notes,
        created_at=c.created_at,
    )


async def list_attendance_corrections(
    session: AsyncSession, *, tenant: TenantContext
) -> list[HRAttendanceCorrectionRead]:
    stmt = (
        select(HRAttendanceCorrection)
        .where(HRAttendanceCorrection.organization_id == tenant.organization_id)
        .options(selectinload(HRAttendanceCorrection.employee))
        .order_by(HRAttendanceCorrection.created_at.desc())
    )
    if "hr.attendance.read" not in tenant.permissions:
        own_emp = (
            await session.execute(
                select(HREmployee.id).where(
                    HREmployee.organization_id == tenant.organization_id,
                    HREmployee.user_id == tenant.user_id,
                )
            )
        ).scalar_one_or_none()
        if own_emp is None:
            return []
        stmt = stmt.where(HRAttendanceCorrection.employee_id == own_emp)
    rows = (await session.execute(stmt)).scalars().all()
    return [_corr_to_read(c, c.employee) for c in rows]


async def review_attendance_correction(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    correction_id: uuid.UUID,
    payload: HRAttendanceCorrectionReview,
    ip_address: str,
) -> HRAttendanceCorrectionRead:
    corr = (
        await session.execute(
            select(HRAttendanceCorrection)
            .where(
                HRAttendanceCorrection.id == correction_id,
                HRAttendanceCorrection.organization_id == tenant.organization_id,
            )
            .options(selectinload(HRAttendanceCorrection.employee))
        )
    ).scalar_one_or_none()
    if corr is None:
        raise NotFoundError("Attendance correction request was not found.")
    if corr.status != "pending":
        raise ConflictError(f"Correction has already been {corr.status}.")

    corr.status = "approved" if payload.decision == "approve" else "rejected"
    corr.reviewed_by_user_id = tenant.user_id
    corr.reviewed_at = datetime.now(UTC)
    corr.review_notes = payload.review_notes.strip()

    if corr.status == "approved":
        hours = _compute_hours(
            corr.requested_check_in_at,
            corr.requested_check_out_at,
            corr.requested_break_minutes,
        )
        rec = (
            await session.execute(
                select(HRAttendanceRecord).where(
                    HRAttendanceRecord.organization_id == tenant.organization_id,
                    HRAttendanceRecord.employee_id == corr.employee_id,
                    HRAttendanceRecord.attendance_date == corr.attendance_date,
                )
            )
        ).scalar_one_or_none()
        if rec is None:
            rec = HRAttendanceRecord(
                organization_id=tenant.organization_id,
                employee_id=corr.employee_id,
                attendance_date=corr.attendance_date,
                timezone=corr.employee.timezone or tenant.organization_timezone,
                check_in_at=corr.requested_check_in_at,
                check_out_at=corr.requested_check_out_at,
                break_minutes=corr.requested_break_minutes,
                working_hours=hours,
                status="present",
                source="correction_approved",
                notes=corr.review_notes or "Approved attendance correction",
            )
            session.add(rec)
        else:
            rec.check_in_at = corr.requested_check_in_at
            rec.check_out_at = corr.requested_check_out_at
            rec.break_minutes = corr.requested_break_minutes
            rec.working_hours = hours
            rec.source = "correction_approved"

    await record_audit_event(
        session,
        action=f"hr.attendance_correction.{corr.status}",
        entity_type="hr_attendance_correction",
        entity_id=str(corr.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"employee_id": str(corr.employee_id)},
    )
    await session.commit()
    return _corr_to_read(corr, corr.employee)


# ---- Leave Management ----


async def list_leave_types(session: AsyncSession, *, tenant: TenantContext) -> list[HRLeaveType]:
    rows = (
        (
            await session.execute(
                select(HRLeaveType)
                .where(HRLeaveType.organization_id == tenant.organization_id)
                .order_by(HRLeaveType.name.asc())
            )
        )
        .scalars()
        .all()
    )
    return list(rows)


async def create_leave_type(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: HRLeaveTypeCreate,
    ip_address: str,
) -> HRLeaveType:
    code = payload.code.strip().upper()
    dup = (
        await session.execute(
            select(HRLeaveType.id).where(
                HRLeaveType.organization_id == tenant.organization_id,
                HRLeaveType.code == code,
            )
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError(f"Leave type code '{code}' already exists.")
    lt = HRLeaveType(
        organization_id=tenant.organization_id,
        code=code,
        name=payload.name.strip(),
        is_paid=payload.is_paid,
        requires_approval=payload.requires_approval,
        default_annual_days=_days_decimal(payload.default_annual_days),
        max_carry_forward_days=_days_decimal(payload.max_carry_forward_days),
    )
    session.add(lt)
    await session.flush()
    await record_audit_event(
        session,
        action="hr.leave_type.create",
        entity_type="hr_leave_type",
        entity_id=str(lt.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"code": lt.code},
    )
    await session.commit()
    await session.refresh(lt)
    return lt


async def list_leave_policies(
    session: AsyncSession, *, tenant: TenantContext
) -> list[HRLeavePolicyRead]:
    rows = (
        (
            await session.execute(
                select(HRLeavePolicy)
                .where(HRLeavePolicy.organization_id == tenant.organization_id)
                .options(selectinload(HRLeavePolicy.leave_type))
                .order_by(HRLeavePolicy.name.asc())
            )
        )
        .scalars()
        .all()
    )
    return [
        HRLeavePolicyRead(
            id=p.id,
            name=p.name,
            leave_type_id=p.leave_type_id,
            leave_type_name=p.leave_type.name,
            employment_type=p.employment_type,
            annual_allowance_days=p.annual_allowance_days,
            accrual_frequency=p.accrual_frequency,
            min_notice_days=p.min_notice_days,
            approval_levels=p.approval_levels,
            is_active=p.is_active,
        )
        for p in rows
    ]


async def create_leave_policy(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: HRLeavePolicyCreate,
    ip_address: str,
) -> HRLeavePolicyRead:
    lt = (
        await session.execute(
            select(HRLeaveType).where(
                HRLeaveType.id == payload.leave_type_id,
                HRLeaveType.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if lt is None:
        raise ValidationError("Selected leave type does not belong to this organization.")
    pol = HRLeavePolicy(
        organization_id=tenant.organization_id,
        name=payload.name.strip(),
        leave_type_id=lt.id,
        employment_type=payload.employment_type.strip(),
        annual_allowance_days=_days_decimal(payload.annual_allowance_days),
        accrual_frequency=payload.accrual_frequency,
        min_notice_days=payload.min_notice_days,
        approval_levels=payload.approval_levels,
    )
    session.add(pol)
    await session.flush()
    await record_audit_event(
        session,
        action="hr.leave_policy.create",
        entity_type="hr_leave_policy",
        entity_id=str(pol.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"name": pol.name},
    )
    await session.commit()
    return HRLeavePolicyRead(
        id=pol.id,
        name=pol.name,
        leave_type_id=pol.leave_type_id,
        leave_type_name=lt.name,
        employment_type=pol.employment_type,
        annual_allowance_days=pol.annual_allowance_days,
        accrual_frequency=pol.accrual_frequency,
        min_notice_days=pol.min_notice_days,
        approval_levels=pol.approval_levels,
        is_active=pol.is_active,
    )


async def upsert_leave_balance(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: HRLeaveBalanceUpsert,
    ip_address: str,
) -> HRLeaveBalanceRead:
    emp = await _get_employee_loaded(session, tenant.organization_id, payload.employee_id)
    lt = (
        await session.execute(
            select(HRLeaveType).where(
                HRLeaveType.id == payload.leave_type_id,
                HRLeaveType.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if lt is None:
        raise ValidationError("Selected leave type does not belong to this organization.")
    bal = (
        await session.execute(
            select(HRLeaveBalance).where(
                HRLeaveBalance.organization_id == tenant.organization_id,
                HRLeaveBalance.employee_id == emp.id,
                HRLeaveBalance.leave_type_id == lt.id,
                HRLeaveBalance.year == payload.year,
            )
        )
    ).scalar_one_or_none()
    if bal is None:
        bal = HRLeaveBalance(
            organization_id=tenant.organization_id,
            employee_id=emp.id,
            leave_type_id=lt.id,
            year=payload.year,
            allocated_days=_days_decimal(payload.allocated_days),
            carried_forward_days=_days_decimal(payload.carried_forward_days),
        )
        session.add(bal)
    else:
        bal.allocated_days = _days_decimal(payload.allocated_days)
        bal.carried_forward_days = _days_decimal(payload.carried_forward_days)
    await session.flush()
    await record_audit_event(
        session,
        action="hr.leave_balance.upsert",
        entity_type="hr_leave_balance",
        entity_id=str(bal.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"employee_id": str(emp.id), "year": payload.year},
    )
    await session.commit()
    avail = bal.allocated_days + bal.carried_forward_days - bal.used_days - bal.pending_days
    return HRLeaveBalanceRead(
        id=bal.id,
        employee_id=emp.id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip(),
        leave_type_id=lt.id,
        leave_type_code=lt.code,
        leave_type_name=lt.name,
        year=bal.year,
        allocated_days=bal.allocated_days,
        carried_forward_days=bal.carried_forward_days,
        used_days=bal.used_days,
        pending_days=bal.pending_days,
        available_days=_days_decimal(avail),
    )


async def list_leave_balances(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    employee_id: uuid.UUID | None = None,
    year: int | None = None,
) -> list[HRLeaveBalanceRead]:
    filters = [HRLeaveBalance.organization_id == tenant.organization_id]
    if "hr.leave.read" not in tenant.permissions:
        own_emp = (
            await session.execute(
                select(HREmployee.id).where(
                    HREmployee.organization_id == tenant.organization_id,
                    HREmployee.user_id == tenant.user_id,
                )
            )
        ).scalar_one_or_none()
        if own_emp is None:
            return []
        filters.append(HRLeaveBalance.employee_id == own_emp)
    elif employee_id is not None:
        filters.append(HRLeaveBalance.employee_id == employee_id)
    if year is not None:
        filters.append(HRLeaveBalance.year == year)
    rows = (
        (
            await session.execute(
                select(HRLeaveBalance)
                .where(*filters)
                .options(
                    selectinload(HRLeaveBalance.employee), selectinload(HRLeaveBalance.leave_type)
                )
                .order_by(HRLeaveBalance.year.desc())
            )
        )
        .scalars()
        .all()
    )
    return [
        HRLeaveBalanceRead(
            id=b.id,
            employee_id=b.employee_id,
            employee_name=f"{b.employee.first_name} {b.employee.last_name}".strip(),
            leave_type_id=b.leave_type_id,
            leave_type_code=b.leave_type.code,
            leave_type_name=b.leave_type.name,
            year=b.year,
            allocated_days=b.allocated_days,
            carried_forward_days=b.carried_forward_days,
            used_days=b.used_days,
            pending_days=b.pending_days,
            available_days=_days_decimal(
                b.allocated_days + b.carried_forward_days - b.used_days - b.pending_days
            ),
        )
        for b in rows
    ]


async def create_leave_request(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: HRLeaveRequestCreate,
    ip_address: str,
) -> HRLeaveRequestRead:
    emp = await _resolve_target_employee_for_self_or_admin(
        session,
        tenant=tenant,
        employee_id=payload.employee_id,
        elevated_permission="hr.leave.approve",
    )
    if payload.end_date < payload.start_date:
        raise ValidationError("Leave end date cannot precede start date.")
    lt = (
        await session.execute(
            select(HRLeaveType).where(
                HRLeaveType.id == payload.leave_type_id,
                HRLeaveType.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if lt is None:
        raise ValidationError("Selected leave type does not belong to this organization.")

    span_days = Decimal((payload.end_date - payload.start_date).days + 1)
    days = _days_decimal(payload.days_count if payload.days_count is not None else span_days)
    if days > span_days:
        raise ValidationError("Requested days cannot exceed the selected date span.")

    # Reject overlapping pending or approved leave requests
    overlap = (
        await session.execute(
            select(HRLeaveRequest.id).where(
                HRLeaveRequest.organization_id == tenant.organization_id,
                HRLeaveRequest.employee_id == emp.id,
                HRLeaveRequest.status.in_(["pending", "approved"]),
                HRLeaveRequest.start_date <= payload.end_date,
                HRLeaveRequest.end_date >= payload.start_date,
            )
        )
    ).scalar_one_or_none()
    if overlap is not None:
        raise ConflictError(
            "Employee already has an overlapping pending or approved leave request."
        )

    # Lock balance row for the request start year
    yr = payload.start_date.year
    bal = (
        await session.execute(
            select(HRLeaveBalance)
            .where(
                HRLeaveBalance.organization_id == tenant.organization_id,
                HRLeaveBalance.employee_id == emp.id,
                HRLeaveBalance.leave_type_id == lt.id,
                HRLeaveBalance.year == yr,
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if bal is None:
        bal = HRLeaveBalance(
            organization_id=tenant.organization_id,
            employee_id=emp.id,
            leave_type_id=lt.id,
            year=yr,
            allocated_days=lt.default_annual_days,
        )
        session.add(bal)
        await session.flush()

    available = bal.allocated_days + bal.carried_forward_days - bal.used_days - bal.pending_days
    if days > available:
        raise ValidationError(
            f"Insufficient {lt.name} balance: requested {days} day(s), "
            f"available {available} day(s)."
        )

    req = HRLeaveRequest(
        organization_id=tenant.organization_id,
        employee_id=emp.id,
        leave_type_id=lt.id,
        start_date=payload.start_date,
        end_date=payload.end_date,
        days_count=days,
        reason=payload.reason.strip(),
        status="pending",
    )
    bal.pending_days = _days_decimal(bal.pending_days + days)
    session.add(req)
    await session.flush()
    await notify_users_with_permission(
        session,
        organization_id=tenant.organization_id,
        permission_code="hr.leave.approve",
        exclude_user_id=tenant.user_id,
        category="hrms",
        title=f"Leave request from {emp.first_name} {emp.last_name}".strip(),
        body=f"{lt.name}: {req.start_date.isoformat()} to {req.end_date.isoformat()} ({days}d)",
        action_url="/app/hrms",
    )
    await record_audit_event(
        session,
        action="hr.leave_request.create",
        entity_type="hr_leave_request",
        entity_id=str(req.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"employee_id": str(emp.id), "days": str(days)},
    )
    await dispatch_workflow_event(
        session,
        organization_id=tenant.organization_id,
        event_type="hr.leave.requested",
        event_id=str(req.id),
        payload={"leave_request_id": str(req.id), "employee_id": str(emp.id), "days": str(days)},
        tenant=tenant,
    )
    await session.commit()
    return _leave_req_to_read(req, emp, lt)


def _leave_req_to_read(r: HRLeaveRequest, emp: HREmployee, lt: HRLeaveType) -> HRLeaveRequestRead:
    return HRLeaveRequestRead(
        id=r.id,
        employee_id=r.employee_id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip(),
        department_name=emp.department.name if emp.department else None,
        leave_type_id=r.leave_type_id,
        leave_type_name=lt.name,
        start_date=r.start_date,
        end_date=r.end_date,
        days_count=r.days_count,
        reason=r.reason,
        status=r.status,
        approver_user_id=r.approver_user_id,
        rejection_reason=r.rejection_reason,
        decided_at=r.decided_at,
        created_at=r.created_at,
    )


async def list_leave_requests(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    status: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> list[HRLeaveRequestRead]:
    filters = [HRLeaveRequest.organization_id == tenant.organization_id]
    if "hr.leave.read" not in tenant.permissions:
        own_emp = (
            await session.execute(
                select(HREmployee.id).where(
                    HREmployee.organization_id == tenant.organization_id,
                    HREmployee.user_id == tenant.user_id,
                )
            )
        ).scalar_one_or_none()
        if own_emp is None:
            return []
        filters.append(HRLeaveRequest.employee_id == own_emp)
    if status:
        filters.append(HRLeaveRequest.status == status)
    if date_from:
        filters.append(HRLeaveRequest.end_date >= date_from)
    if date_to:
        filters.append(HRLeaveRequest.start_date <= date_to)
    rows = (
        (
            await session.execute(
                select(HRLeaveRequest)
                .where(*filters)
                .options(
                    selectinload(HRLeaveRequest.employee).selectinload(HREmployee.department),
                    selectinload(HRLeaveRequest.leave_type),
                )
                .order_by(HRLeaveRequest.start_date.desc())
            )
        )
        .scalars()
        .all()
    )
    return [_leave_req_to_read(r, r.employee, r.leave_type) for r in rows]


async def decide_leave_request(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    request_id: uuid.UUID,
    payload: HRLeaveDecisionRequest,
    ip_address: str,
) -> HRLeaveRequestRead:
    req = (
        await session.execute(
            select(HRLeaveRequest)
            .where(
                HRLeaveRequest.id == request_id,
                HRLeaveRequest.organization_id == tenant.organization_id,
            )
            .options(
                selectinload(HRLeaveRequest.employee).selectinload(HREmployee.department),
                selectinload(HRLeaveRequest.leave_type),
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if req is None:
        raise NotFoundError("Leave request was not found.")
    if req.status != "pending":
        raise ConflictError(f"Leave request has already been {req.status}.")

    if payload.decision == "reject" and not payload.rejection_reason.strip():
        raise ValidationError("Provide a rejection reason when rejecting a leave request.")

    bal = (
        await session.execute(
            select(HRLeaveBalance)
            .where(
                HRLeaveBalance.organization_id == tenant.organization_id,
                HRLeaveBalance.employee_id == req.employee_id,
                HRLeaveBalance.leave_type_id == req.leave_type_id,
                HRLeaveBalance.year == req.start_date.year,
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if bal is not None:
        bal.pending_days = max(Decimal("0.00"), _days_decimal(bal.pending_days - req.days_count))
        if payload.decision == "approve":
            bal.used_days = _days_decimal(bal.used_days + req.days_count)

    req.status = "approved" if payload.decision == "approve" else "rejected"
    req.approver_user_id = tenant.user_id
    req.rejection_reason = payload.rejection_reason.strip() if req.status == "rejected" else ""
    req.decided_at = datetime.now(UTC)

    # Mark approved leave days on attendance calendar if absent
    if req.status == "approved":
        cur = req.start_date
        while cur <= req.end_date:
            exists = (
                await session.execute(
                    select(HRAttendanceRecord.id).where(
                        HRAttendanceRecord.organization_id == tenant.organization_id,
                        HRAttendanceRecord.employee_id == req.employee_id,
                        HRAttendanceRecord.attendance_date == cur,
                    )
                )
            ).scalar_one_or_none()
            if exists is None:
                session.add(
                    HRAttendanceRecord(
                        organization_id=tenant.organization_id,
                        employee_id=req.employee_id,
                        attendance_date=cur,
                        timezone=req.employee.timezone or tenant.organization_timezone,
                        status="on_leave",
                        source="leave_approved",
                        notes=req.leave_type.name,
                    )
                )
            cur += timedelta(days=1)

    if req.employee.user_id is not None:
        await create_notification_if_absent(
            session,
            organization_id=tenant.organization_id,
            recipient_user_id=req.employee.user_id,
            category="hrms",
            title=f"Leave request {req.status}",
            body=(
                f"{req.leave_type.name}: "
                f"{req.start_date.isoformat()} to {req.end_date.isoformat()}"
            ),
            action_url="/app/hrms",
        )
    await record_audit_event(
        session,
        action=f"hr.leave_request.{req.status}",
        entity_type="hr_leave_request",
        entity_id=str(req.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"employee_id": str(req.employee_id), "status": req.status},
    )
    await dispatch_workflow_event(
        session,
        organization_id=tenant.organization_id,
        event_type=f"hr.leave.{req.status}",
        event_id=str(req.id),
        payload={"leave_request_id": str(req.id), "employee_id": str(req.employee_id)},
        tenant=tenant,
    )
    await session.commit()
    return _leave_req_to_read(req, req.employee, req.leave_type)


# ---- Recruitment & ATS ----


async def list_job_openings(
    session: AsyncSession, *, tenant: TenantContext
) -> list[HRJobOpeningRead]:
    rows = (
        (
            await session.execute(
                select(HRJobOpening)
                .where(HRJobOpening.organization_id == tenant.organization_id)
                .options(selectinload(HRJobOpening.department))
                .order_by(HRJobOpening.opened_at.desc())
            )
        )
        .scalars()
        .all()
    )
    counts_raw = (
        await session.execute(
            select(HRJobApplication.job_opening_id, func.count(HRJobApplication.id))
            .where(HRJobApplication.organization_id == tenant.organization_id)
            .group_by(HRJobApplication.job_opening_id)
        )
    ).all()
    counts = {jid: int(c) for jid, c in counts_raw}
    return [
        HRJobOpeningRead(
            id=j.id,
            code=j.code,
            title=j.title,
            department_id=j.department_id,
            department_name=j.department.name if j.department else None,
            employment_type=j.employment_type,
            location=j.location,
            headcount=j.headcount,
            description=j.description,
            requirements=j.requirements,
            status=j.status,
            opened_at=j.opened_at,
            target_close_date=j.target_close_date,
            application_count=counts.get(j.id, 0),
            created_at=j.created_at,
        )
        for j in rows
    ]


async def create_job_opening(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: HRJobOpeningCreate,
    ip_address: str,
) -> HRJobOpeningRead:
    org_id = tenant.organization_id
    code = (payload.code or _gen_code("JOB")).strip().upper()
    dup = (
        await session.execute(
            select(HRJobOpening.id).where(
                HRJobOpening.organization_id == org_id, HRJobOpening.code == code
            )
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError(f"Job opening code '{code}' already exists.")
    dept_name: str | None = None
    if payload.department_id is not None:
        dept = await _get_dept(session, org_id, payload.department_id)
        dept_name = dept.name
    if payload.designation_id is not None:
        desig_ok = (
            await session.execute(
                select(HRDesignation.id).where(
                    HRDesignation.id == payload.designation_id,
                    HRDesignation.organization_id == org_id,
                )
            )
        ).scalar_one_or_none()
        if desig_ok is None:
            raise ValidationError("Selected designation does not belong to this organization.")
    if payload.hiring_manager_employee_id is not None:
        await _get_employee_loaded(session, org_id, payload.hiring_manager_employee_id)
    job = HRJobOpening(
        organization_id=org_id,
        code=code,
        title=payload.title.strip(),
        department_id=payload.department_id,
        designation_id=payload.designation_id,
        hiring_manager_employee_id=payload.hiring_manager_employee_id,
        employment_type=payload.employment_type,
        location=payload.location.strip(),
        headcount=payload.headcount,
        description=payload.description.strip(),
        requirements=payload.requirements.strip(),
        status=payload.status,
        opened_at=payload.opened_at or org_today(tenant.organization_timezone),
        target_close_date=payload.target_close_date,
    )
    session.add(job)
    await session.flush()
    await record_audit_event(
        session,
        action="hr.job_opening.create",
        entity_type="hr_job_opening",
        entity_id=str(job.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"code": job.code, "title": job.title},
    )
    await session.commit()
    return HRJobOpeningRead(
        id=job.id,
        code=job.code,
        title=job.title,
        department_id=job.department_id,
        department_name=dept_name,
        employment_type=job.employment_type,
        location=job.location,
        headcount=job.headcount,
        description=job.description,
        requirements=job.requirements,
        status=job.status,
        opened_at=job.opened_at,
        target_close_date=job.target_close_date,
        application_count=0,
        created_at=job.created_at,
    )


async def list_candidates(session: AsyncSession, *, tenant: TenantContext) -> list[HRCandidate]:
    rows = (
        (
            await session.execute(
                select(HRCandidate)
                .where(HRCandidate.organization_id == tenant.organization_id)
                .order_by(HRCandidate.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return list(rows)


async def create_candidate(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: HRCandidateCreate,
    ip_address: str,
) -> HRCandidate:
    email = normalize_optional_email(payload.email)
    if not email:
        raise ValidationError("Provide a valid candidate email address.")
    cand = HRCandidate(
        organization_id=tenant.organization_id,
        full_name=payload.full_name.strip(),
        email=email,
        phone=normalize_optional_phone(payload.phone),
        current_company=payload.current_company.strip(),
        source=payload.source,
        resume_url=payload.resume_url.strip(),
        notes=payload.notes.strip(),
    )
    session.add(cand)
    await session.flush()
    await record_audit_event(
        session,
        action="hr.candidate.create",
        entity_type="hr_candidate",
        entity_id=str(cand.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"source": cand.source},
    )
    await session.commit()
    await session.refresh(cand)
    return cand


async def list_applications(
    session: AsyncSession, *, tenant: TenantContext
) -> list[HRJobApplicationRead]:
    rows = (
        (
            await session.execute(
                select(HRJobApplication)
                .where(HRJobApplication.organization_id == tenant.organization_id)
                .options(
                    selectinload(HRJobApplication.job_opening),
                    selectinload(HRJobApplication.candidate),
                )
                .order_by(HRJobApplication.applied_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [_app_to_read(a) for a in rows]


def _app_to_read(a: HRJobApplication) -> HRJobApplicationRead:
    return HRJobApplicationRead(
        id=a.id,
        job_opening_id=a.job_opening_id,
        job_title=a.job_opening.title,
        candidate_id=a.candidate_id,
        candidate_name=a.candidate.full_name,
        candidate_email=a.candidate.email,
        stage=a.stage,
        offer_status=a.offer_status,
        hiring_decision=a.hiring_decision,
        decision_notes=a.decision_notes,
        converted_employee_id=a.converted_employee_id,
        applied_at=a.applied_at,
    )


async def create_application(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: HRJobApplicationCreate,
    ip_address: str,
) -> HRJobApplicationRead:
    org_id = tenant.organization_id
    job = (
        await session.execute(
            select(HRJobOpening).where(
                HRJobOpening.id == payload.job_opening_id, HRJobOpening.organization_id == org_id
            )
        )
    ).scalar_one_or_none()
    cand = (
        await session.execute(
            select(HRCandidate).where(
                HRCandidate.id == payload.candidate_id, HRCandidate.organization_id == org_id
            )
        )
    ).scalar_one_or_none()
    if job is None or cand is None:
        raise ValidationError("Job opening and candidate must belong to this organization.")
    dup = (
        await session.execute(
            select(HRJobApplication.id).where(
                HRJobApplication.organization_id == org_id,
                HRJobApplication.job_opening_id == job.id,
                HRJobApplication.candidate_id == cand.id,
            )
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError("Candidate has already applied for this job opening.")
    app = HRJobApplication(
        organization_id=org_id,
        job_opening_id=job.id,
        candidate_id=cand.id,
    )
    session.add(app)
    await session.flush()
    await record_audit_event(
        session,
        action="hr.application.create",
        entity_type="hr_job_application",
        entity_id=str(app.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"job_code": job.code},
    )
    await session.commit()
    app.job_opening = job
    app.candidate = cand
    return _app_to_read(app)


async def update_application(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    application_id: uuid.UUID,
    payload: HRJobApplicationUpdate,
    ip_address: str,
) -> HRJobApplicationRead:
    app = (
        await session.execute(
            select(HRJobApplication)
            .where(
                HRJobApplication.id == application_id,
                HRJobApplication.organization_id == tenant.organization_id,
            )
            .options(
                selectinload(HRJobApplication.job_opening),
                selectinload(HRJobApplication.candidate),
            )
        )
    ).scalar_one_or_none()
    if app is None:
        raise NotFoundError("Job application was not found.")
    if payload.hiring_decision is not None and payload.hiring_decision != "pending":
        if "hr.recruitment.decide" not in tenant.permissions:
            raise AuthorizationError("Recording hiring decisions requires hr.recruitment.decide.")
        app.hiring_decision = payload.hiring_decision
        app.decided_by_user_id = tenant.user_id
    if payload.stage is not None:
        if payload.stage == "hired" and "hr.recruitment.decide" not in tenant.permissions:
            raise AuthorizationError("Marking an application hired requires hr.recruitment.decide.")
        app.stage = payload.stage
    if payload.offer_status is not None:
        app.offer_status = payload.offer_status
    if payload.decision_notes is not None:
        app.decision_notes = payload.decision_notes.strip()
    await record_audit_event(
        session,
        action="hr.application.update",
        entity_type="hr_job_application",
        entity_id=str(app.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"stage": app.stage, "offer_status": app.offer_status},
    )
    await session.commit()
    return _app_to_read(app)


async def hire_and_convert_application(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    application_id: uuid.UUID,
    payload: HRHireConvertRequest,
    ip_address: str,
) -> HREmployeeRead:
    app = (
        await session.execute(
            select(HRJobApplication)
            .where(
                HRJobApplication.id == application_id,
                HRJobApplication.organization_id == tenant.organization_id,
            )
            .options(
                selectinload(HRJobApplication.job_opening),
                selectinload(HRJobApplication.candidate),
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if app is None:
        raise NotFoundError("Job application was not found.")
    if app.converted_employee_id is not None:
        raise ConflictError("Candidate application has already been converted to an employee.")
    if app.hiring_decision == "reject" or app.stage in {"rejected", "withdrawn"}:
        raise ConflictError("Cannot convert a rejected or withdrawn application into an employee.")

    parts = app.candidate.full_name.strip().split(" ", 1)
    first_name = parts[0]
    last_name = parts[1] if len(parts) > 1 else ""
    emp_read = await create_employee(
        session,
        tenant=tenant,
        payload=HREmployeeCreate(
            first_name=first_name,
            last_name=last_name,
            work_email=payload.work_email or app.candidate.email,
            personal_email=app.candidate.email,
            personal_phone=app.candidate.phone,
            job_title=payload.job_title or app.job_opening.title,
            department_id=payload.department_id or app.job_opening.department_id,
            manager_employee_id=payload.manager_employee_id
            or app.job_opening.hiring_manager_employee_id,
            employment_type=payload.employment_type,
            employment_status="probation",
            joining_date=payload.joining_date,
            timezone=payload.timezone,
        ),
        ip_address=ip_address,
        hired_from_application_id=app.id,
        commit=False,
    )
    app.stage = "hired"
    app.offer_status = "accepted"
    app.hiring_decision = "hire"
    app.decided_by_user_id = tenant.user_id
    app.converted_employee_id = emp_read.id
    await record_audit_event(
        session,
        action="hr.candidate.convert_to_employee",
        entity_type="hr_job_application",
        entity_id=str(app.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"employee_id": str(emp_read.id)},
    )
    await dispatch_workflow_event(
        session,
        organization_id=tenant.organization_id,
        event_type="hr.candidate.hired",
        event_id=str(app.id),
        payload={"application_id": str(app.id), "employee_id": str(emp_read.id)},
        tenant=tenant,
    )
    await session.commit()
    return emp_read


async def list_interviews(session: AsyncSession, *, tenant: TenantContext) -> list[HRInterviewRead]:
    rows = (
        (
            await session.execute(
                select(HRInterview)
                .where(HRInterview.organization_id == tenant.organization_id)
                .options(
                    selectinload(HRInterview.application).selectinload(HRJobApplication.candidate),
                    selectinload(HRInterview.application).selectinload(
                        HRJobApplication.job_opening
                    ),
                )
                .order_by(HRInterview.scheduled_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [_interview_to_read(i) for i in rows]


def _interview_to_read(i: HRInterview) -> HRInterviewRead:
    return HRInterviewRead(
        id=i.id,
        application_id=i.application_id,
        candidate_name=i.application.candidate.full_name,
        job_title=i.application.job_opening.title,
        interviewer_user_id=i.interviewer_user_id,
        round_name=i.round_name,
        scheduled_at=i.scheduled_at,
        duration_minutes=i.duration_minutes,
        meeting_link=i.meeting_link,
        status=i.status,
        rating=i.rating,
        feedback=i.feedback,
        recommendation=i.recommendation,
    )


async def create_interview(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: HRInterviewCreate,
    ip_address: str,
) -> HRInterviewRead:
    app = (
        await session.execute(
            select(HRJobApplication)
            .where(
                HRJobApplication.id == payload.application_id,
                HRJobApplication.organization_id == tenant.organization_id,
            )
            .options(
                selectinload(HRJobApplication.candidate),
                selectinload(HRJobApplication.job_opening),
            )
        )
    ).scalar_one_or_none()
    if app is None:
        raise ValidationError("Job application does not belong to this organization.")
    if payload.interviewer_user_id is not None:
        await ensure_active_org_member(
            session,
            organization_id=tenant.organization_id,
            user_id=payload.interviewer_user_id,
        )
    iv = HRInterview(
        organization_id=tenant.organization_id,
        application_id=app.id,
        interviewer_user_id=payload.interviewer_user_id,
        round_name=payload.round_name.strip(),
        scheduled_at=as_utc(payload.scheduled_at) or datetime.now(UTC),
        duration_minutes=payload.duration_minutes,
        meeting_link=payload.meeting_link.strip(),
    )
    if app.stage in {"applied", "screening"}:
        app.stage = "interview"
    session.add(iv)
    await session.flush()
    await record_audit_event(
        session,
        action="hr.interview.schedule",
        entity_type="hr_interview",
        entity_id=str(iv.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"round_name": iv.round_name},
    )
    await session.commit()
    iv.application = app
    return _interview_to_read(iv)


async def update_interview_feedback(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    interview_id: uuid.UUID,
    payload: HRInterviewFeedbackUpdate,
    ip_address: str,
) -> HRInterviewRead:
    iv = (
        await session.execute(
            select(HRInterview)
            .where(
                HRInterview.id == interview_id,
                HRInterview.organization_id == tenant.organization_id,
            )
            .options(
                selectinload(HRInterview.application).selectinload(HRJobApplication.candidate),
                selectinload(HRInterview.application).selectinload(HRJobApplication.job_opening),
            )
        )
    ).scalar_one_or_none()
    if iv is None:
        raise NotFoundError("Interview was not found.")
    iv.status = payload.status
    iv.rating = payload.rating
    iv.feedback = payload.feedback.strip()
    iv.recommendation = payload.recommendation
    await record_audit_event(
        session,
        action="hr.interview.feedback",
        entity_type="hr_interview",
        entity_id=str(iv.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"status": iv.status, "recommendation": iv.recommendation},
    )
    await session.commit()
    return _interview_to_read(iv)


# Unused import guard check
_ = (and_,)
