"""HRMS API router: employees, org chart, documents, attendance, leave, and recruitment."""

from __future__ import annotations

import uuid
from datetime import date

from fastapi import APIRouter, Depends, File, Form, Query, Request, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_module_and_permission
from nbos.core.config import Settings, get_settings
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.hrms import (
    HRAttendanceCheckInRequest,
    HRAttendanceCheckOutRequest,
    HRAttendanceCorrectionCreate,
    HRAttendanceCorrectionRead,
    HRAttendanceCorrectionReview,
    HRAttendanceRecordRead,
    HRCandidateCreate,
    HRCandidateRead,
    HRDepartmentNodeRead,
    HRDepartmentUpdate,
    HRDesignationCreate,
    HRDesignationRead,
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
    HRLeaveTypeRead,
    HRMSSummaryRead,
    HROrgChartResponse,
    HRTeamCreate,
    HRTeamRead,
)
from nbos.services.hrms_service import (
    attendance_check_in,
    attendance_check_out,
    create_application,
    create_attendance_correction,
    create_candidate,
    create_designation,
    create_employee,
    create_interview,
    create_job_opening,
    create_leave_policy,
    create_leave_request,
    create_leave_type,
    create_team,
    decide_leave_request,
    download_employee_document,
    get_employee_detail,
    get_hrms_summary,
    get_org_chart,
    hire_and_convert_application,
    list_applications,
    list_attendance,
    list_attendance_corrections,
    list_candidates,
    list_designations,
    list_employee_documents,
    list_employee_history,
    list_employees,
    list_interviews,
    list_job_openings,
    list_leave_balances,
    list_leave_policies,
    list_leave_requests,
    list_leave_types,
    list_teams,
    review_attendance_correction,
    update_application,
    update_department_hierarchy,
    update_employee,
    update_interview_feedback,
    upload_employee_document,
    upsert_leave_balance,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/hrms",
    tags=["HRMS"],
)


@router.get("/summary", response_model=HRMSSummaryRead)
async def hrms_summary_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.employees.read")),
    session: AsyncSession = Depends(get_db_session),
) -> HRMSSummaryRead:
    return await get_hrms_summary(session, tenant=tenant)


@router.get("/org-chart", response_model=HROrgChartResponse)
async def hrms_org_chart_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.employees.read")),
    session: AsyncSession = Depends(get_db_session),
) -> HROrgChartResponse:
    return await get_org_chart(session, tenant=tenant)


@router.patch("/departments/{department_id}", response_model=HRDepartmentNodeRead)
async def update_department_hierarchy_endpoint(
    department_id: uuid.UUID,
    payload: HRDepartmentUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.org.manage")),
    session: AsyncSession = Depends(get_db_session),
) -> HRDepartmentNodeRead:
    d = await update_department_hierarchy(
        session,
        tenant=tenant,
        department_id=department_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return HRDepartmentNodeRead(
        id=d.id,
        code=d.code,
        name=d.name,
        description=d.description,
        cost_center=d.cost_center,
        parent_department_id=d.parent_department_id,
        head_user_id=d.head_user_id,
        is_active=d.is_active,
    )


@router.get("/teams", response_model=list[HRTeamRead])
async def list_teams_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.employees.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[HRTeamRead]:
    rows = await list_teams(session, tenant=tenant)
    return [HRTeamRead.model_validate(r, from_attributes=True) for r in rows]


@router.post("/teams", response_model=HRTeamRead, status_code=status.HTTP_201_CREATED)
async def create_team_endpoint(
    payload: HRTeamCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.org.manage")),
    session: AsyncSession = Depends(get_db_session),
) -> HRTeamRead:
    t = await create_team(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
    return HRTeamRead.model_validate(t, from_attributes=True)


@router.get("/designations", response_model=list[HRDesignationRead])
async def list_designations_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.employees.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[HRDesignationRead]:
    rows = await list_designations(session, tenant=tenant)
    return [HRDesignationRead.model_validate(r, from_attributes=True) for r in rows]


@router.post("/designations", response_model=HRDesignationRead, status_code=status.HTTP_201_CREATED)
async def create_designation_endpoint(
    payload: HRDesignationCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.org.manage")),
    session: AsyncSession = Depends(get_db_session),
) -> HRDesignationRead:
    d = await create_designation(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
    return HRDesignationRead.model_validate(d, from_attributes=True)


@router.get("/employees", response_model=dict[str, object])
async def list_employees_endpoint(
    search: str | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.employees.read")),
    session: AsyncSession = Depends(get_db_session),
) -> dict[str, object]:
    items, total = await list_employees(
        session,
        tenant=tenant,
        search=search,
        department_id=department_id,
        status=status_filter,
        limit=limit,
        offset=offset,
    )
    return {"items": [i.model_dump() for i in items], "total": total}


@router.post("/employees", response_model=HREmployeeRead, status_code=status.HTTP_201_CREATED)
async def create_employee_endpoint(
    payload: HREmployeeCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.employees.write")),
    session: AsyncSession = Depends(get_db_session),
) -> HREmployeeRead:
    return await create_employee(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/employees/{employee_id}", response_model=HREmployeeRead)
async def get_employee_endpoint(
    employee_id: uuid.UUID,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.employees.read")),
    session: AsyncSession = Depends(get_db_session),
) -> HREmployeeRead:
    return await get_employee_detail(session, tenant=tenant, employee_id=employee_id)


@router.patch("/employees/{employee_id}", response_model=HREmployeeRead)
async def update_employee_endpoint(
    employee_id: uuid.UUID,
    payload: HREmployeeUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.employees.write")),
    session: AsyncSession = Depends(get_db_session),
) -> HREmployeeRead:
    return await update_employee(
        session,
        tenant=tenant,
        employee_id=employee_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.get("/employees/{employee_id}/history", response_model=list[HREmploymentHistoryRead])
async def employee_history_endpoint(
    employee_id: uuid.UUID,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.employees.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[HREmploymentHistoryRead]:
    return await list_employee_history(session, tenant=tenant, employee_id=employee_id)


@router.get("/employees/{employee_id}/documents", response_model=list[HREmployeeDocumentRead])
async def list_employee_documents_endpoint(
    employee_id: uuid.UUID,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.documents.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[HREmployeeDocumentRead]:
    return await list_employee_documents(session, tenant=tenant, employee_id=employee_id)


@router.post(
    "/employees/{employee_id}/documents",
    response_model=HREmployeeDocumentRead,
    status_code=status.HTTP_201_CREATED,
)
async def upload_employee_document_endpoint(
    employee_id: uuid.UUID,
    request: Request,
    file: UploadFile = File(...),
    title: str = Form(default=""),
    category: str = Form(default="general"),
    is_confidential: bool = Form(default=True),
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.documents.write")),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> HREmployeeDocumentRead:
    data = await file.read()
    return await upload_employee_document(
        session,
        settings=settings,
        tenant=tenant,
        employee_id=employee_id,
        title=title,
        category=category,
        is_confidential=is_confidential,
        filename=file.filename or "document.txt",
        content_type=file.content_type,
        payload=data,
        ip_address=get_client_ip(request),
    )


@router.get("/documents/{document_id}/download")
async def download_employee_document_endpoint(
    document_id: uuid.UUID,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.documents.read")),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> Response:
    doc, data = await download_employee_document(
        session, settings=settings, tenant=tenant, document_id=document_id
    )
    return Response(
        content=data,
        media_type=doc.mime_type,
        headers={
            "Content-Disposition": f'attachment; filename="{doc.filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


# ---- Attendance ----


@router.get("/attendance", response_model=list[HRAttendanceRecordRead])
async def list_attendance_endpoint(
    employee_id: uuid.UUID | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.employees.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[HRAttendanceRecordRead]:
    return await list_attendance(
        session,
        tenant=tenant,
        employee_id=employee_id,
        date_from=date_from,
        date_to=date_to,
        limit=limit,
    )


@router.post(
    "/attendance/check-in",
    response_model=HRAttendanceRecordRead,
    status_code=status.HTTP_201_CREATED,
)
async def attendance_check_in_endpoint(
    payload: HRAttendanceCheckInRequest,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.attendance.write")),
    session: AsyncSession = Depends(get_db_session),
) -> HRAttendanceRecordRead:
    return await attendance_check_in(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.post("/attendance/check-out", response_model=HRAttendanceRecordRead)
async def attendance_check_out_endpoint(
    payload: HRAttendanceCheckOutRequest,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.attendance.write")),
    session: AsyncSession = Depends(get_db_session),
) -> HRAttendanceRecordRead:
    return await attendance_check_out(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/attendance/corrections", response_model=list[HRAttendanceCorrectionRead])
async def list_corrections_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.employees.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[HRAttendanceCorrectionRead]:
    return await list_attendance_corrections(session, tenant=tenant)


@router.post(
    "/attendance/corrections",
    response_model=HRAttendanceCorrectionRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_correction_endpoint(
    payload: HRAttendanceCorrectionCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.attendance.write")),
    session: AsyncSession = Depends(get_db_session),
) -> HRAttendanceCorrectionRead:
    return await create_attendance_correction(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.post(
    "/attendance/corrections/{correction_id}/review",
    response_model=HRAttendanceCorrectionRead,
)
async def review_correction_endpoint(
    correction_id: uuid.UUID,
    payload: HRAttendanceCorrectionReview,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.attendance.approve")),
    session: AsyncSession = Depends(get_db_session),
) -> HRAttendanceCorrectionRead:
    return await review_attendance_correction(
        session,
        tenant=tenant,
        correction_id=correction_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


# ---- Leave ----


@router.get("/leave/types", response_model=list[HRLeaveTypeRead])
async def list_leave_types_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.employees.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[HRLeaveTypeRead]:
    rows = await list_leave_types(session, tenant=tenant)
    return [HRLeaveTypeRead.model_validate(r, from_attributes=True) for r in rows]


@router.post("/leave/types", response_model=HRLeaveTypeRead, status_code=status.HTTP_201_CREATED)
async def create_leave_type_endpoint(
    payload: HRLeaveTypeCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.leave.approve")),
    session: AsyncSession = Depends(get_db_session),
) -> HRLeaveTypeRead:
    lt = await create_leave_type(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
    return HRLeaveTypeRead.model_validate(lt, from_attributes=True)


@router.get("/leave/policies", response_model=list[HRLeavePolicyRead])
async def list_leave_policies_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.leave.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[HRLeavePolicyRead]:
    return await list_leave_policies(session, tenant=tenant)


@router.post(
    "/leave/policies", response_model=HRLeavePolicyRead, status_code=status.HTTP_201_CREATED
)
async def create_leave_policy_endpoint(
    payload: HRLeavePolicyCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.leave.approve")),
    session: AsyncSession = Depends(get_db_session),
) -> HRLeavePolicyRead:
    return await create_leave_policy(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/leave/balances", response_model=list[HRLeaveBalanceRead])
async def list_leave_balances_endpoint(
    employee_id: uuid.UUID | None = Query(default=None),
    year: int | None = Query(default=None),
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.employees.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[HRLeaveBalanceRead]:
    return await list_leave_balances(session, tenant=tenant, employee_id=employee_id, year=year)


@router.put("/leave/balances", response_model=HRLeaveBalanceRead)
async def upsert_leave_balance_endpoint(
    payload: HRLeaveBalanceUpsert,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.leave.approve")),
    session: AsyncSession = Depends(get_db_session),
) -> HRLeaveBalanceRead:
    return await upsert_leave_balance(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/leave/requests", response_model=list[HRLeaveRequestRead])
async def list_leave_requests_endpoint(
    status_filter: str | None = Query(default=None, alias="status"),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.employees.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[HRLeaveRequestRead]:
    return await list_leave_requests(
        session, tenant=tenant, status=status_filter, date_from=date_from, date_to=date_to
    )


@router.post(
    "/leave/requests",
    response_model=HRLeaveRequestRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_leave_request_endpoint(
    payload: HRLeaveRequestCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.leave.write")),
    session: AsyncSession = Depends(get_db_session),
) -> HRLeaveRequestRead:
    return await create_leave_request(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.post("/leave/requests/{request_id}/decide", response_model=HRLeaveRequestRead)
async def decide_leave_request_endpoint(
    request_id: uuid.UUID,
    payload: HRLeaveDecisionRequest,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.leave.approve")),
    session: AsyncSession = Depends(get_db_session),
) -> HRLeaveRequestRead:
    return await decide_leave_request(
        session,
        tenant=tenant,
        request_id=request_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


# ---- Recruitment / ATS ----


@router.get("/recruitment/jobs", response_model=list[HRJobOpeningRead])
async def list_jobs_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.recruitment.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[HRJobOpeningRead]:
    return await list_job_openings(session, tenant=tenant)


@router.post(
    "/recruitment/jobs",
    response_model=HRJobOpeningRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_job_endpoint(
    payload: HRJobOpeningCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.recruitment.write")),
    session: AsyncSession = Depends(get_db_session),
) -> HRJobOpeningRead:
    return await create_job_opening(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/recruitment/candidates", response_model=list[HRCandidateRead])
async def list_candidates_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.recruitment.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[HRCandidateRead]:
    rows = await list_candidates(session, tenant=tenant)
    return [HRCandidateRead.model_validate(r, from_attributes=True) for r in rows]


@router.post(
    "/recruitment/candidates",
    response_model=HRCandidateRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_candidate_endpoint(
    payload: HRCandidateCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.recruitment.write")),
    session: AsyncSession = Depends(get_db_session),
) -> HRCandidateRead:
    c = await create_candidate(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
    return HRCandidateRead.model_validate(c, from_attributes=True)


@router.get("/recruitment/applications", response_model=list[HRJobApplicationRead])
async def list_applications_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.recruitment.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[HRJobApplicationRead]:
    return await list_applications(session, tenant=tenant)


@router.post(
    "/recruitment/applications",
    response_model=HRJobApplicationRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_application_endpoint(
    payload: HRJobApplicationCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.recruitment.write")),
    session: AsyncSession = Depends(get_db_session),
) -> HRJobApplicationRead:
    return await create_application(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.patch("/recruitment/applications/{application_id}", response_model=HRJobApplicationRead)
async def update_application_endpoint(
    application_id: uuid.UUID,
    payload: HRJobApplicationUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.recruitment.write")),
    session: AsyncSession = Depends(get_db_session),
) -> HRJobApplicationRead:
    return await update_application(
        session,
        tenant=tenant,
        application_id=application_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.post(
    "/recruitment/applications/{application_id}/hire",
    response_model=HREmployeeRead,
    status_code=status.HTTP_201_CREATED,
)
async def hire_convert_endpoint(
    application_id: uuid.UUID,
    payload: HRHireConvertRequest,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.recruitment.decide")),
    session: AsyncSession = Depends(get_db_session),
) -> HREmployeeRead:
    return await hire_and_convert_application(
        session,
        tenant=tenant,
        application_id=application_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.get("/recruitment/interviews", response_model=list[HRInterviewRead])
async def list_interviews_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.recruitment.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[HRInterviewRead]:
    return await list_interviews(session, tenant=tenant)


@router.post(
    "/recruitment/interviews",
    response_model=HRInterviewRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_interview_endpoint(
    payload: HRInterviewCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.recruitment.write")),
    session: AsyncSession = Depends(get_db_session),
) -> HRInterviewRead:
    return await create_interview(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.patch("/recruitment/interviews/{interview_id}", response_model=HRInterviewRead)
async def update_interview_feedback_endpoint(
    interview_id: uuid.UUID,
    payload: HRInterviewFeedbackUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("hrms", "hr.recruitment.write")),
    session: AsyncSession = Depends(get_db_session),
) -> HRInterviewRead:
    return await update_interview_feedback(
        session,
        tenant=tenant,
        interview_id=interview_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
