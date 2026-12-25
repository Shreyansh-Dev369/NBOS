"""Payroll API router with granular RBAC and strict self-service payslip isolation."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import (
    get_client_ip,
    require_module,
    require_module_and_permission,
)
from nbos.core.errors import AuthorizationError
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.payroll import (
    PayrollAdjustmentCreate,
    PayrollAdjustmentRead,
    PayrollCompensationCreate,
    PayrollCompensationRead,
    PayrollComponentCreate,
    PayrollComponentRead,
    PayrollComponentUpdate,
    PayrollPayslipRead,
    PayrollPeriodCreate,
    PayrollPeriodRead,
    PayrollRuleSetCreate,
    PayrollRuleSetRead,
    PayrollRunCreate,
    PayrollRunDecisionRequest,
    PayrollRunRead,
    PayrollStructureCreate,
    PayrollStructureRead,
    PayrollSummaryRead,
)
from nbos.services.payroll_service import (
    create_adjustment,
    create_compensation,
    create_component,
    create_payroll_run,
    create_period,
    create_rule_set,
    create_structure,
    decide_payroll_run,
    finalize_payroll_run,
    get_payroll_run_detail,
    get_payroll_summary,
    list_adjustments,
    list_compensations,
    list_components,
    list_payroll_runs,
    list_payslips,
    list_periods,
    list_rule_sets,
    list_structures,
    submit_payroll_run,
    update_component,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/payroll",
    tags=["Payroll"],
)


@router.get("/summary", response_model=PayrollSummaryRead)
async def payroll_summary_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PayrollSummaryRead:
    return await get_payroll_summary(session, tenant=tenant)


@router.get("/rule-sets", response_model=list[PayrollRuleSetRead])
async def list_rule_sets_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[PayrollRuleSetRead]:
    rows = await list_rule_sets(session, tenant=tenant)
    return [PayrollRuleSetRead.model_validate(r, from_attributes=True) for r in rows]


@router.post(
    "/rule-sets", response_model=PayrollRuleSetRead, status_code=status.HTTP_201_CREATED
)
async def create_rule_set_endpoint(
    payload: PayrollRuleSetCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.write")),
    session: AsyncSession = Depends(get_db_session),
) -> PayrollRuleSetRead:
    r = await create_rule_set(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
    return PayrollRuleSetRead.model_validate(r, from_attributes=True)


@router.get("/components", response_model=list[PayrollComponentRead])
async def list_components_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[PayrollComponentRead]:
    rows = await list_components(session, tenant=tenant)
    return [PayrollComponentRead.model_validate(r, from_attributes=True) for r in rows]


@router.post(
    "/components", response_model=PayrollComponentRead, status_code=status.HTTP_201_CREATED
)
async def create_component_endpoint(
    payload: PayrollComponentCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.write")),
    session: AsyncSession = Depends(get_db_session),
) -> PayrollComponentRead:
    c = await create_component(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
    return PayrollComponentRead.model_validate(c, from_attributes=True)


@router.patch("/components/{component_id}", response_model=PayrollComponentRead)
async def update_component_endpoint(
    component_id: uuid.UUID,
    payload: PayrollComponentUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.write")),
    session: AsyncSession = Depends(get_db_session),
) -> PayrollComponentRead:
    c = await update_component(
        session,
        tenant=tenant,
        component_id=component_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return PayrollComponentRead.model_validate(c, from_attributes=True)


@router.get("/structures", response_model=list[PayrollStructureRead])
async def list_structures_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[PayrollStructureRead]:
    return await list_structures(session, tenant=tenant)


@router.post(
    "/structures", response_model=PayrollStructureRead, status_code=status.HTTP_201_CREATED
)
async def create_structure_endpoint(
    payload: PayrollStructureCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.write")),
    session: AsyncSession = Depends(get_db_session),
) -> PayrollStructureRead:
    return await create_structure(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/compensations", response_model=list[PayrollCompensationRead])
async def list_compensations_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[PayrollCompensationRead]:
    return await list_compensations(session, tenant=tenant)


@router.post(
    "/compensations",
    response_model=PayrollCompensationRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_compensation_endpoint(
    payload: PayrollCompensationCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.write")),
    session: AsyncSession = Depends(get_db_session),
) -> PayrollCompensationRead:
    return await create_compensation(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/periods", response_model=list[PayrollPeriodRead])
async def list_periods_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[PayrollPeriodRead]:
    rows = await list_periods(session, tenant=tenant)
    return [PayrollPeriodRead.model_validate(r, from_attributes=True) for r in rows]


@router.post("/periods", response_model=PayrollPeriodRead, status_code=status.HTTP_201_CREATED)
async def create_period_endpoint(
    payload: PayrollPeriodCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.write")),
    session: AsyncSession = Depends(get_db_session),
) -> PayrollPeriodRead:
    p = await create_period(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )
    return PayrollPeriodRead.model_validate(p, from_attributes=True)


@router.get("/adjustments", response_model=list[PayrollAdjustmentRead])
async def list_adjustments_endpoint(
    period_id: uuid.UUID | None = Query(default=None),
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[PayrollAdjustmentRead]:
    return await list_adjustments(session, tenant=tenant, period_id=period_id)


@router.post(
    "/adjustments",
    response_model=PayrollAdjustmentRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_adjustment_endpoint(
    payload: PayrollAdjustmentCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.write")),
    session: AsyncSession = Depends(get_db_session),
) -> PayrollAdjustmentRead:
    return await create_adjustment(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/runs", response_model=list[PayrollRunRead])
async def list_runs_endpoint(
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[PayrollRunRead]:
    return await list_payroll_runs(session, tenant=tenant)


@router.post("/runs", response_model=PayrollRunRead, status_code=status.HTTP_201_CREATED)
async def create_run_endpoint(
    payload: PayrollRunCreate,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.write")),
    session: AsyncSession = Depends(get_db_session),
) -> PayrollRunRead:
    return await create_payroll_run(
        session, tenant=tenant, payload=payload, ip_address=get_client_ip(request)
    )


@router.get("/runs/{run_id}", response_model=PayrollRunRead)
async def get_run_endpoint(
    run_id: uuid.UUID,
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.read")),
    session: AsyncSession = Depends(get_db_session),
) -> PayrollRunRead:
    return await get_payroll_run_detail(session, tenant=tenant, run_id=run_id)


@router.post("/runs/{run_id}/submit", response_model=PayrollRunRead)
async def submit_run_endpoint(
    run_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.write")),
    session: AsyncSession = Depends(get_db_session),
) -> PayrollRunRead:
    return await submit_payroll_run(
        session, tenant=tenant, run_id=run_id, ip_address=get_client_ip(request)
    )


@router.post("/runs/{run_id}/decide", response_model=PayrollRunRead)
async def decide_run_endpoint(
    run_id: uuid.UUID,
    payload: PayrollRunDecisionRequest,
    request: Request,
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.approve")),
    session: AsyncSession = Depends(get_db_session),
) -> PayrollRunRead:
    return await decide_payroll_run(
        session,
        tenant=tenant,
        run_id=run_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.post("/runs/{run_id}/finalize", response_model=PayrollRunRead)
async def finalize_run_endpoint(
    run_id: uuid.UUID,
    request: Request,
    post_to_finance: bool = Query(default=True),
    tenant: TenantContext = Depends(require_module_and_permission("payroll", "payroll.approve")),
    session: AsyncSession = Depends(get_db_session),
) -> PayrollRunRead:
    return await finalize_payroll_run(
        session,
        tenant=tenant,
        run_id=run_id,
        post_to_finance=post_to_finance,
        ip_address=get_client_ip(request),
    )


@router.get("/payslips", response_model=list[PayrollPayslipRead])
async def list_payslips_endpoint(
    employee_id: uuid.UUID | None = Query(default=None),
    tenant: TenantContext = Depends(require_module("payroll")),
    session: AsyncSession = Depends(get_db_session),
) -> list[PayrollPayslipRead]:
    if (
        "payroll.read" not in tenant.permissions
        and "payroll.payslips.self_read" not in tenant.permissions
    ):
        raise AuthorizationError("Access to payslips requires payroll.read or self_read.")
    return await list_payslips(session, tenant=tenant, employee_id=employee_id)
