"""Payroll service: strict RBAC, Decimal calculation, approval gates, payslips, Finance sync."""

from __future__ import annotations

import secrets
import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.core.errors import AuthorizationError, ConflictError, NotFoundError, ValidationError
from nbos.db.models import (
    FinanceCategory,
    FinanceTransaction,
    HREmployee,
    PayrollAdjustment,
    PayrollEmployeeCompensation,
    PayrollPayslip,
    PayrollPeriod,
    PayrollRuleSet,
    PayrollRun,
    PayrollRunItem,
    PayrollSalaryComponent,
    PayrollSalaryStructure,
    PayrollSalaryStructureItem,
)
from nbos.db.repository import TenantContext
from nbos.schemas.payroll import (
    PayrollAdjustmentCreate,
    PayrollAdjustmentRead,
    PayrollCompensationCreate,
    PayrollCompensationRead,
    PayrollComponentCreate,
    PayrollComponentUpdate,
    PayrollPayslipRead,
    PayrollPeriodCreate,
    PayrollRuleSetCreate,
    PayrollRunCreate,
    PayrollRunDecisionRequest,
    PayrollRunItemRead,
    PayrollRunRead,
    PayrollStructureCreate,
    PayrollStructureItemRead,
    PayrollStructureRead,
    PayrollSummaryRead,
)
from nbos.services.audit_service import record_audit_event
from nbos.services.finance_service import ensure_default_categories
from nbos.services.notification_service import notify_users_with_permission
from nbos.services.payroll_rules import (
    ZERO,
    AdjustmentLine,
    ComponentLine,
    calculate_employee_payroll,
    d_money,
)
from nbos.services.workflow_service import dispatch_workflow_event

JURISDICTION_DISCLAIMER = (
    "Calculations use explicitly configured salary structures and org-defined rule sets "
    "(Decimal ROUND_HALF_UP). No jurisdiction-specific statutory tax filing or labour-law "
    "compliance is claimed."
)


def _gen_num(prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(3).upper()}"


async def get_payroll_summary(
    session: AsyncSession, *, tenant: TenantContext
) -> PayrollSummaryRead:
    org_id = tenant.organization_id
    active_comps = int(
        (
            await session.execute(
                select(func.count(PayrollEmployeeCompensation.id)).where(
                    PayrollEmployeeCompensation.organization_id == org_id,
                    PayrollEmployeeCompensation.is_active.is_(True),
                )
            )
        ).scalar_one()
    )
    open_periods = int(
        (
            await session.execute(
                select(func.count(PayrollPeriod.id)).where(
                    PayrollPeriod.organization_id == org_id,
                    PayrollPeriod.status == "open",
                )
            )
        ).scalar_one()
    )
    pending_runs = int(
        (
            await session.execute(
                select(func.count(PayrollRun.id)).where(
                    PayrollRun.organization_id == org_id,
                    PayrollRun.status == "pending_approval",
                )
            )
        ).scalar_one()
    )
    finalized_rows = (
        (
            await session.execute(
                select(PayrollRun).where(
                    PayrollRun.organization_id == org_id,
                    PayrollRun.status == "finalized",
                )
            )
        )
        .scalars()
        .all()
    )
    gross = sum((r.total_gross for r in finalized_rows), ZERO)
    net = sum((r.total_net for r in finalized_rows), ZERO)
    ded = sum((r.total_deductions for r in finalized_rows), ZERO)
    currency = finalized_rows[0].currency if finalized_rows else "USD"
    return PayrollSummaryRead(
        active_compensations=active_comps,
        open_periods=open_periods,
        pending_approval_runs=pending_runs,
        finalized_runs=len(finalized_rows),
        total_finalized_gross=d_money(gross),
        total_finalized_net=d_money(net),
        total_finalized_deductions=d_money(ded),
        currency=currency,
        jurisdiction_disclaimer=JURISDICTION_DISCLAIMER,
    )


# ---- Rule Sets ----


async def list_rule_sets(session: AsyncSession, *, tenant: TenantContext) -> list[PayrollRuleSet]:
    rows = (
        (
            await session.execute(
                select(PayrollRuleSet)
                .where(PayrollRuleSet.organization_id == tenant.organization_id)
                .order_by(PayrollRuleSet.effective_from.desc())
            )
        )
        .scalars()
        .all()
    )
    return list(rows)


async def create_rule_set(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: PayrollRuleSetCreate,
    ip_address: str,
) -> PayrollRuleSet:
    jur = payload.jurisdiction_code.strip().upper()
    dup = (
        await session.execute(
            select(PayrollRuleSet.id).where(
                PayrollRuleSet.organization_id == tenant.organization_id,
                PayrollRuleSet.jurisdiction_code == jur,
                PayrollRuleSet.version == payload.version.strip(),
            )
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError(f"Rule set {jur} v{payload.version} already exists.")
    if payload.effective_to and payload.effective_to < payload.effective_from:
        raise ValidationError("effective_to cannot precede effective_from.")
    rs = PayrollRuleSet(
        organization_id=tenant.organization_id,
        name=payload.name.strip(),
        jurisdiction_code=jur,
        version=payload.version.strip(),
        effective_from=payload.effective_from,
        effective_to=payload.effective_to,
        statutory_compliance_claimed=False,  # Never auto-claim statutory compliance
        source_reference=payload.source_reference.strip(),
        rules_json=dict(payload.rules_json),
    )
    session.add(rs)
    await session.flush()
    await record_audit_event(
        session,
        action="payroll.rule_set.create",
        entity_type="payroll_rule_set",
        entity_id=str(rs.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"jurisdiction": rs.jurisdiction_code, "version": rs.version},
    )
    await session.commit()
    await session.refresh(rs)
    return rs


# ---- Components & Structures ----


async def list_components(
    session: AsyncSession, *, tenant: TenantContext
) -> list[PayrollSalaryComponent]:
    rows = (
        (
            await session.execute(
                select(PayrollSalaryComponent)
                .where(PayrollSalaryComponent.organization_id == tenant.organization_id)
                .order_by(PayrollSalaryComponent.kind.asc(), PayrollSalaryComponent.code.asc())
            )
        )
        .scalars()
        .all()
    )
    return list(rows)


async def create_component(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: PayrollComponentCreate,
    ip_address: str,
) -> PayrollSalaryComponent:
    code = payload.code.strip().upper()
    dup = (
        await session.execute(
            select(PayrollSalaryComponent.id).where(
                PayrollSalaryComponent.organization_id == tenant.organization_id,
                PayrollSalaryComponent.code == code,
            )
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError(f"Salary component code '{code}' already exists.")
    comp = PayrollSalaryComponent(
        organization_id=tenant.organization_id,
        code=code,
        name=payload.name.strip(),
        kind=payload.kind,
        calc_method=payload.calc_method,
        default_amount=d_money(payload.default_amount),
        default_percent=d_money(payload.default_percent),
    )
    session.add(comp)
    await session.flush()
    await record_audit_event(
        session,
        action="payroll.component.create",
        entity_type="payroll_component",
        entity_id=str(comp.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"code": comp.code, "kind": comp.kind},
    )
    await session.commit()
    await session.refresh(comp)
    return comp


async def update_component(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    component_id: uuid.UUID,
    payload: PayrollComponentUpdate,
    ip_address: str,
) -> PayrollSalaryComponent:
    comp = (
        await session.execute(
            select(PayrollSalaryComponent).where(
                PayrollSalaryComponent.id == component_id,
                PayrollSalaryComponent.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if comp is None:
        raise NotFoundError("Salary component was not found.")
    fields = payload.model_fields_set
    if "name" in fields and payload.name is not None:
        comp.name = payload.name.strip()
    if "kind" in fields and payload.kind is not None:
        comp.kind = payload.kind
    if "calc_method" in fields and payload.calc_method is not None:
        comp.calc_method = payload.calc_method
    if "default_amount" in fields and payload.default_amount is not None:
        comp.default_amount = d_money(payload.default_amount)
    if "default_percent" in fields and payload.default_percent is not None:
        comp.default_percent = d_money(payload.default_percent)
    if "is_active" in fields and payload.is_active is not None:
        comp.is_active = payload.is_active
    await record_audit_event(
        session,
        action="payroll.component.update",
        entity_type="payroll_component",
        entity_id=str(comp.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"code": comp.code, "kind": comp.kind, "is_active": comp.is_active},
    )
    await session.commit()
    await session.refresh(comp)
    return comp


def _structure_to_read(s: PayrollSalaryStructure) -> PayrollStructureRead:
    return PayrollStructureRead(
        id=s.id,
        code=s.code,
        name=s.name,
        currency=s.currency,
        pay_frequency=s.pay_frequency,
        description=s.description,
        is_active=s.is_active,
        items=[
            PayrollStructureItemRead(
                id=i.id,
                component_id=i.component_id,
                component_code=i.component.code,
                component_name=i.component.name,
                kind=i.component.kind,
                calc_method=i.component.calc_method,
                amount_override=i.amount_override,
                percent_override=i.percent_override,
            )
            for i in s.items
        ],
    )


async def list_structures(
    session: AsyncSession, *, tenant: TenantContext
) -> list[PayrollStructureRead]:
    rows = (
        (
            await session.execute(
                select(PayrollSalaryStructure)
                .where(PayrollSalaryStructure.organization_id == tenant.organization_id)
                .options(
                    selectinload(PayrollSalaryStructure.items).selectinload(
                        PayrollSalaryStructureItem.component
                    )
                )
                .order_by(PayrollSalaryStructure.name.asc())
            )
        )
        .scalars()
        .all()
    )
    return [_structure_to_read(s) for s in rows]


async def create_structure(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: PayrollStructureCreate,
    ip_address: str,
) -> PayrollStructureRead:
    org_id = tenant.organization_id
    code = payload.code.strip().upper()
    dup = (
        await session.execute(
            select(PayrollSalaryStructure.id).where(
                PayrollSalaryStructure.organization_id == org_id,
                PayrollSalaryStructure.code == code,
            )
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError(f"Salary structure code '{code}' already exists.")
    struct = PayrollSalaryStructure(
        organization_id=org_id,
        code=code,
        name=payload.name.strip(),
        currency=payload.currency.upper(),
        pay_frequency=payload.pay_frequency,
        description=payload.description.strip(),
    )
    session.add(struct)
    await session.flush()

    seen_comps: set[uuid.UUID] = set()
    for item in payload.items:
        if item.component_id in seen_comps:
            continue
        seen_comps.add(item.component_id)
        comp = (
            await session.execute(
                select(PayrollSalaryComponent.id).where(
                    PayrollSalaryComponent.id == item.component_id,
                    PayrollSalaryComponent.organization_id == org_id,
                )
            )
        ).scalar_one_or_none()
        if comp is None:
            raise ValidationError("Salary component does not belong to this organization.")
        session.add(
            PayrollSalaryStructureItem(
                organization_id=org_id,
                structure_id=struct.id,
                component_id=item.component_id,
                amount_override=d_money(item.amount_override)
                if item.amount_override is not None
                else None,
                percent_override=d_money(item.percent_override)
                if item.percent_override is not None
                else None,
            )
        )
    await session.flush()
    await record_audit_event(
        session,
        action="payroll.structure.create",
        entity_type="payroll_structure",
        entity_id=str(struct.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"code": struct.code},
    )
    await session.commit()
    loaded = (
        await session.execute(
            select(PayrollSalaryStructure)
            .where(PayrollSalaryStructure.id == struct.id)
            .options(
                selectinload(PayrollSalaryStructure.items).selectinload(
                    PayrollSalaryStructureItem.component
                )
            )
        )
    ).scalar_one()
    return _structure_to_read(loaded)


# ---- Employee Compensation ----


async def list_compensations(
    session: AsyncSession, *, tenant: TenantContext
) -> list[PayrollCompensationRead]:
    rows = (
        (
            await session.execute(
                select(PayrollEmployeeCompensation)
                .where(PayrollEmployeeCompensation.organization_id == tenant.organization_id)
                .options(
                    selectinload(PayrollEmployeeCompensation.employee),
                    selectinload(PayrollEmployeeCompensation.salary_structure),
                )
                .order_by(PayrollEmployeeCompensation.effective_from.desc())
            )
        )
        .scalars()
        .all()
    )
    return [_comp_to_read(c) for c in rows]


def _comp_to_read(c: PayrollEmployeeCompensation) -> PayrollCompensationRead:
    return PayrollCompensationRead(
        id=c.id,
        employee_id=c.employee_id,
        employee_name=f"{c.employee.first_name} {c.employee.last_name}".strip(),
        employee_code=c.employee.employee_code,
        salary_structure_id=c.salary_structure_id,
        salary_structure_name=c.salary_structure.name if c.salary_structure else None,
        base_salary=c.base_salary,
        currency=c.currency,
        pay_frequency=c.pay_frequency,
        payment_method=c.payment_method,
        bank_account_last4=c.bank_account_last4,
        effective_from=c.effective_from,
        is_active=c.is_active,
    )


async def create_compensation(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: PayrollCompensationCreate,
    ip_address: str,
) -> PayrollCompensationRead:
    org_id = tenant.organization_id
    emp = (
        await session.execute(
            select(HREmployee).where(
                HREmployee.id == payload.employee_id,
                HREmployee.organization_id == org_id,
            )
        )
    ).scalar_one_or_none()
    if emp is None:
        raise ValidationError("Employee does not belong to this organization.")
    if payload.salary_structure_id is not None:
        struct = (
            await session.execute(
                select(PayrollSalaryStructure).where(
                    PayrollSalaryStructure.id == payload.salary_structure_id,
                    PayrollSalaryStructure.organization_id == org_id,
                )
            )
        ).scalar_one_or_none()
        if struct is None:
            raise ValidationError("Salary structure does not belong to this organization.")

    # Deactivate prior active compensation record for same employee
    prior_rows = (
        (
            await session.execute(
                select(PayrollEmployeeCompensation).where(
                    PayrollEmployeeCompensation.organization_id == org_id,
                    PayrollEmployeeCompensation.employee_id == emp.id,
                    PayrollEmployeeCompensation.is_active.is_(True),
                )
            )
        )
        .scalars()
        .all()
    )
    for p in prior_rows:
        p.is_active = False

    rec = PayrollEmployeeCompensation(
        organization_id=org_id,
        employee_id=emp.id,
        salary_structure_id=payload.salary_structure_id,
        base_salary=d_money(payload.base_salary),
        currency=payload.currency.upper(),
        pay_frequency=payload.pay_frequency,
        payment_method=payload.payment_method.strip(),
        bank_account_last4=payload.bank_account_last4.strip()[-4:],
        effective_from=payload.effective_from,
        is_active=True,
    )
    session.add(rec)
    await session.flush()
    # Audit log intentionally omits base_salary and bank digits!
    await record_audit_event(
        session,
        action="payroll.compensation.assign",
        entity_type="payroll_compensation",
        entity_id=str(rec.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"employee_id": str(emp.id), "currency": rec.currency},
    )
    await session.commit()
    loaded = (
        await session.execute(
            select(PayrollEmployeeCompensation)
            .where(PayrollEmployeeCompensation.id == rec.id)
            .options(
                selectinload(PayrollEmployeeCompensation.employee),
                selectinload(PayrollEmployeeCompensation.salary_structure),
            )
        )
    ).scalar_one()
    return _comp_to_read(loaded)


# ---- Periods & Adjustments ----


async def list_periods(session: AsyncSession, *, tenant: TenantContext) -> list[PayrollPeriod]:
    rows = (
        (
            await session.execute(
                select(PayrollPeriod)
                .where(PayrollPeriod.organization_id == tenant.organization_id)
                .order_by(PayrollPeriod.start_date.desc())
            )
        )
        .scalars()
        .all()
    )
    return list(rows)


async def create_period(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: PayrollPeriodCreate,
    ip_address: str,
) -> PayrollPeriod:
    if payload.end_date < payload.start_date:
        raise ValidationError("Period end date cannot precede start date.")
    code = payload.code.strip().upper()
    dup = (
        await session.execute(
            select(PayrollPeriod.id).where(
                PayrollPeriod.organization_id == tenant.organization_id,
                PayrollPeriod.code == code,
            )
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError(f"Payroll period code '{code}' already exists.")
    period = PayrollPeriod(
        organization_id=tenant.organization_id,
        code=code,
        name=payload.name.strip(),
        start_date=payload.start_date,
        end_date=payload.end_date,
        pay_date=payload.pay_date,
        status="open",
    )
    session.add(period)
    await session.flush()
    await record_audit_event(
        session,
        action="payroll.period.create",
        entity_type="payroll_period",
        entity_id=str(period.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"code": period.code},
    )
    await session.commit()
    await session.refresh(period)
    return period


async def create_adjustment(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: PayrollAdjustmentCreate,
    ip_address: str,
) -> PayrollAdjustmentRead:
    org_id = tenant.organization_id
    period = (
        await session.execute(
            select(PayrollPeriod).where(
                PayrollPeriod.id == payload.period_id,
                PayrollPeriod.organization_id == org_id,
            )
        )
    ).scalar_one_or_none()
    if period is None:
        raise ValidationError("Payroll period does not belong to this organization.")
    if period.status != "open":
        raise ConflictError(f"Cannot add adjustment to {period.status} payroll period.")
    emp = (
        await session.execute(
            select(HREmployee).where(
                HREmployee.id == payload.employee_id,
                HREmployee.organization_id == org_id,
            )
        )
    ).scalar_one_or_none()
    if emp is None:
        raise ValidationError("Employee does not belong to this organization.")
    adj = PayrollAdjustment(
        organization_id=org_id,
        period_id=period.id,
        employee_id=emp.id,
        kind=payload.kind,
        amount=d_money(payload.amount),
        reason=payload.reason.strip(),
        created_by_user_id=tenant.user_id,
    )
    session.add(adj)
    await session.flush()
    await record_audit_event(
        session,
        action="payroll.adjustment.create",
        entity_type="payroll_adjustment",
        entity_id=str(adj.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"period_id": str(period.id), "employee_id": str(emp.id), "kind": adj.kind},
    )
    await session.commit()
    return PayrollAdjustmentRead(
        id=adj.id,
        period_id=adj.period_id,
        employee_id=adj.employee_id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip(),
        kind=adj.kind,
        amount=adj.amount,
        reason=adj.reason,
        created_at=adj.created_at,
    )


async def list_adjustments(
    session: AsyncSession, *, tenant: TenantContext, period_id: uuid.UUID | None = None
) -> list[PayrollAdjustmentRead]:
    stmt = (
        select(PayrollAdjustment)
        .where(PayrollAdjustment.organization_id == tenant.organization_id)
        .options(selectinload(PayrollAdjustment.employee))
        .order_by(PayrollAdjustment.created_at.desc())
    )
    if period_id is not None:
        stmt = stmt.where(PayrollAdjustment.period_id == period_id)
    rows = (await session.execute(stmt)).scalars().all()
    return [
        PayrollAdjustmentRead(
            id=a.id,
            period_id=a.period_id,
            employee_id=a.employee_id,
            employee_name=f"{a.employee.first_name} {a.employee.last_name}".strip(),
            kind=a.kind,
            amount=a.amount,
            reason=a.reason,
            created_at=a.created_at,
        )
        for a in rows
    ]


# ---- Payroll Runs (Draft -> Pending Approval -> Approved -> Finalized) ----


def _run_to_read(run: PayrollRun, *, include_items: bool = True) -> PayrollRunRead:
    return PayrollRunRead(
        id=run.id,
        run_number=run.run_number,
        period_id=run.period_id,
        period_name=run.period.name if run.period else "",
        rule_set_id=run.rule_set_id,
        rule_set_name=run.rule_set.name if run.rule_set else None,
        currency=run.currency,
        status=run.status,
        employee_count=run.employee_count,
        total_gross=run.total_gross,
        total_deductions=run.total_deductions,
        total_net=run.total_net,
        total_employer_contributions=run.total_employer_contributions,
        statutory_compliance_claimed=run.statutory_compliance_claimed,
        reconciled_transaction_id=run.reconciled_transaction_id,
        rejection_reason=run.rejection_reason,
        notes=run.notes,
        submitted_at=run.submitted_at,
        approved_at=run.approved_at,
        finalized_at=run.finalized_at,
        created_at=run.created_at,
        items=[
            PayrollRunItemRead(
                id=i.id,
                employee_id=i.employee_id,
                employee_name=f"{i.employee.first_name} {i.employee.last_name}".strip(),
                employee_code=i.employee.employee_code,
                base_salary=i.base_salary,
                total_earnings=i.total_earnings,
                total_adjustments=i.total_adjustments,
                gross_pay=i.gross_pay,
                total_deductions=i.total_deductions,
                employer_contributions=i.employer_contributions,
                net_pay=i.net_pay,
                breakdown_json=dict(i.breakdown_json or {}),
            )
            for i in run.items
        ]
        if include_items
        else [],
    )


async def _load_run(
    session: AsyncSession, org_id: uuid.UUID, run_id: uuid.UUID, *, for_update: bool = False
) -> PayrollRun:
    stmt = (
        select(PayrollRun)
        .where(PayrollRun.id == run_id, PayrollRun.organization_id == org_id)
        .options(
            selectinload(PayrollRun.period),
            selectinload(PayrollRun.rule_set),
            selectinload(PayrollRun.items).selectinload(PayrollRunItem.employee),
        )
    )
    if for_update:
        stmt = stmt.with_for_update()
    run = (await session.execute(stmt)).scalar_one_or_none()
    if run is None:
        raise NotFoundError("Payroll run was not found.")
    return run


async def create_payroll_run(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: PayrollRunCreate,
    ip_address: str,
) -> PayrollRunRead:
    org_id = tenant.organization_id
    if payload.idempotency_key:
        existing = (
            await session.execute(
                select(PayrollRun.id).where(
                    PayrollRun.organization_id == org_id,
                    PayrollRun.idempotency_key == payload.idempotency_key.strip(),
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            return _run_to_read(await _load_run(session, org_id, existing))

    period = (
        await session.execute(
            select(PayrollPeriod).where(
                PayrollPeriod.id == payload.period_id,
                PayrollPeriod.organization_id == org_id,
            )
        )
    ).scalar_one_or_none()
    if period is None:
        raise ValidationError("Payroll period does not belong to this organization.")
    if period.status != "open":
        raise ConflictError(f"Cannot create a payroll run for a {period.status} period.")

    rule_set: PayrollRuleSet | None = None
    if payload.rule_set_id is not None:
        rule_set = (
            await session.execute(
                select(PayrollRuleSet).where(
                    PayrollRuleSet.id == payload.rule_set_id,
                    PayrollRuleSet.organization_id == org_id,
                )
            )
        ).scalar_one_or_none()
        if rule_set is None:
            raise ValidationError("Payroll rule set does not belong to this organization.")

    comps = (
        (
            await session.execute(
                select(PayrollEmployeeCompensation)
                .join(HREmployee, HREmployee.id == PayrollEmployeeCompensation.employee_id)
                .where(
                    PayrollEmployeeCompensation.organization_id == org_id,
                    PayrollEmployeeCompensation.is_active.is_(True),
                    HREmployee.employment_status.in_(
                        ["active", "probation", "on_leave", "notice_period"]
                    ),
                )
                .options(
                    selectinload(PayrollEmployeeCompensation.employee),
                    selectinload(PayrollEmployeeCompensation.salary_structure)
                    .selectinload(PayrollSalaryStructure.items)
                    .selectinload(PayrollSalaryStructureItem.component),
                )
            )
        )
        .scalars()
        .all()
    )
    if not comps:
        raise ValidationError("No active employee compensation records found for payroll run.")

    adjs = (
        (
            await session.execute(
                select(PayrollAdjustment).where(
                    PayrollAdjustment.organization_id == org_id,
                    PayrollAdjustment.period_id == period.id,
                )
            )
        )
        .scalars()
        .all()
    )
    adjs_by_emp: dict[uuid.UUID, list[AdjustmentLine]] = {}
    for a in adjs:
        adjs_by_emp.setdefault(a.employee_id, []).append(
            AdjustmentLine(kind=a.kind, amount=a.amount, reason=a.reason)
        )

    run = PayrollRun(
        organization_id=org_id,
        run_number=_gen_num("PAY"),
        period_id=period.id,
        rule_set_id=rule_set.id if rule_set else None,
        currency=comps[0].currency,
        status="draft",
        statutory_compliance_claimed=False,
        idempotency_key=payload.idempotency_key.strip() if payload.idempotency_key else None,
        notes=payload.notes.strip(),
    )
    session.add(run)
    await session.flush()

    total_gross = ZERO
    total_ded = ZERO
    total_net = ZERO
    total_emp_contrib = ZERO

    jur_code = rule_set.jurisdiction_code if rule_set else "GENERIC"
    rule_ver = rule_set.version if rule_set else "none"
    rules_json = rule_set.rules_json if rule_set else {}

    for comp in comps:
        comp_lines: list[ComponentLine] = []
        if comp.salary_structure is not None:
            for sitem in comp.salary_structure.items:
                c = sitem.component
                if not c.is_active:
                    continue
                comp_lines.append(
                    ComponentLine(
                        code=c.code,
                        name=c.name,
                        kind=c.kind,
                        calc_method=c.calc_method,
                        amount=sitem.amount_override
                        if sitem.amount_override is not None
                        else c.default_amount,
                        percent=sitem.percent_override
                        if sitem.percent_override is not None
                        else c.default_percent,
                    )
                )
        res = calculate_employee_payroll(
            base_salary=comp.base_salary,
            components=comp_lines,
            adjustments=adjs_by_emp.get(comp.employee_id, []),
            rules_json=rules_json,
            jurisdiction_code=jur_code,
            rule_version=rule_ver,
        )
        session.add(
            PayrollRunItem(
                organization_id=org_id,
                payroll_run_id=run.id,
                employee_id=comp.employee_id,
                base_salary=res.base_salary,
                total_earnings=res.total_earnings,
                total_adjustments=res.total_adjustments,
                gross_pay=res.gross_pay,
                total_deductions=res.total_deductions,
                employer_contributions=res.employer_contributions,
                net_pay=res.net_pay,
                breakdown_json=res.breakdown,
            )
        )
        total_gross = d_money(total_gross + res.gross_pay)
        total_ded = d_money(total_ded + res.total_deductions)
        total_net = d_money(total_net + res.net_pay)
        total_emp_contrib = d_money(total_emp_contrib + res.employer_contributions)

    run.employee_count = len(comps)
    run.total_gross = total_gross
    run.total_deductions = total_ded
    run.total_net = total_net
    run.total_employer_contributions = total_emp_contrib

    await record_audit_event(
        session,
        action="payroll.run.create",
        entity_type="payroll_run",
        entity_id=str(run.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={
            "run_number": run.run_number,
            "employee_count": run.employee_count,
            "status": run.status,
        },
    )
    await session.commit()
    return _run_to_read(await _load_run(session, org_id, run.id))


async def list_payroll_runs(
    session: AsyncSession, *, tenant: TenantContext
) -> list[PayrollRunRead]:
    rows = (
        (
            await session.execute(
                select(PayrollRun)
                .where(PayrollRun.organization_id == tenant.organization_id)
                .options(selectinload(PayrollRun.period), selectinload(PayrollRun.rule_set))
                .order_by(PayrollRun.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return [_run_to_read(r, include_items=False) for r in rows]


async def get_payroll_run_detail(
    session: AsyncSession, *, tenant: TenantContext, run_id: uuid.UUID
) -> PayrollRunRead:
    return _run_to_read(await _load_run(session, tenant.organization_id, run_id))


async def submit_payroll_run(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    run_id: uuid.UUID,
    ip_address: str,
) -> PayrollRunRead:
    run = await _load_run(session, tenant.organization_id, run_id, for_update=True)
    if run.status != "draft":
        raise ConflictError(f"Only draft payroll runs can be submitted (current: {run.status}).")
    run.status = "pending_approval"
    run.submitted_at = datetime.now(UTC)
    await notify_users_with_permission(
        session,
        organization_id=tenant.organization_id,
        permission_code="payroll.approve",
        exclude_user_id=tenant.user_id,
        category="payroll",
        title=f"Payroll run awaiting approval: {run.run_number}",
        body=f"Period {run.period.name} ({run.employee_count} employees).",
        action_url="/app/payroll",
    )
    await record_audit_event(
        session,
        action="payroll.run.submit",
        entity_type="payroll_run",
        entity_id=str(run.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"run_number": run.run_number, "status": run.status},
    )
    await session.commit()
    return _run_to_read(await _load_run(session, tenant.organization_id, run.id))


async def decide_payroll_run(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    run_id: uuid.UUID,
    payload: PayrollRunDecisionRequest,
    ip_address: str,
) -> PayrollRunRead:
    run = await _load_run(session, tenant.organization_id, run_id, for_update=True)
    if run.status != "pending_approval":
        raise ConflictError(
            "Only pending_approval payroll runs can be approved or rejected "
            f"(current: {run.status})."
        )
    if payload.decision == "reject":
        if not payload.rejection_reason.strip():
            raise ValidationError("Provide a rejection reason.")
        run.status = "rejected"
        run.rejection_reason = payload.rejection_reason.strip()
    else:
        run.status = "approved"
        run.approved_by_user_id = tenant.user_id
        run.approved_at = datetime.now(UTC)
    await record_audit_event(
        session,
        action=f"payroll.run.{run.status}",
        entity_type="payroll_run",
        entity_id=str(run.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"run_number": run.run_number, "status": run.status},
    )
    await dispatch_workflow_event(
        session,
        organization_id=tenant.organization_id,
        event_type=f"payroll.run.{run.status}",
        event_id=str(run.id),
        payload={"run_id": str(run.id), "run_number": run.run_number, "status": run.status},
        tenant=tenant,
    )
    await session.commit()
    return _run_to_read(await _load_run(session, tenant.organization_id, run.id))


async def finalize_payroll_run(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    run_id: uuid.UUID,
    post_to_finance: bool,
    ip_address: str,
) -> PayrollRunRead:
    org_id = tenant.organization_id
    run = await _load_run(session, org_id, run_id, for_update=True)
    if run.status != "approved":
        raise ConflictError(
            f"Approval is required before finalizing a payroll run (current: {run.status})."
        )
    # Generate immutable payslips
    now = datetime.now(UTC)
    for item in run.items:
        exists = (
            await session.execute(
                select(PayrollPayslip.id).where(
                    PayrollPayslip.payroll_run_id == run.id,
                    PayrollPayslip.employee_id == item.employee_id,
                )
            )
        ).scalar_one_or_none()
        if exists is None:
            session.add(
                PayrollPayslip(
                    organization_id=org_id,
                    payslip_number=_gen_num("SLP"),
                    payroll_run_id=run.id,
                    period_id=run.period_id,
                    employee_id=item.employee_id,
                    currency=run.currency,
                    gross_pay=item.gross_pay,
                    total_deductions=item.total_deductions,
                    net_pay=item.net_pay,
                    statutory_compliance_claimed=False,
                    snapshot_json={
                        "run_number": run.run_number,
                        "period_name": run.period.name,
                        "period_start": run.period.start_date.isoformat(),
                        "period_end": run.period.end_date.isoformat(),
                        "pay_date": run.period.pay_date.isoformat(),
                        "employee_code": item.employee.employee_code,
                        "employee_name": (
                            f"{item.employee.first_name} {item.employee.last_name}".strip()
                        ),
                        "breakdown": item.breakdown_json,
                        "disclaimer": JURISDICTION_DISCLAIMER,
                    },
                    issued_at=now,
                )
            )

    if post_to_finance and run.reconciled_transaction_id is None and run.total_gross > ZERO:
        cats = await ensure_default_categories(session, organization_id=org_id)
        payroll_cat = next(
            (c for c in cats if c.kind == "expense" and "payroll" in c.name.lower()),
            None,
        )
        if payroll_cat is None:
            payroll_cat = FinanceCategory(
                organization_id=org_id,
                name="Payroll & Contractors",
                kind="expense",
                is_system=True,
            )
            session.add(payroll_cat)
            await session.flush()
        tx = FinanceTransaction(
            organization_id=org_id,
            kind="expense",
            category_id=payroll_cat.id,
            amount=d_money(run.total_gross + run.total_employer_contributions),
            currency=run.currency,
            transaction_date=run.period.pay_date,
            description=f"Payroll reconciliation — {run.run_number} ({run.period.name})",
            created_by_user_id=tenant.user_id,
        )
        session.add(tx)
        await session.flush()
        run.reconciled_transaction_id = tx.id

    run.status = "finalized"
    run.finalized_at = now
    run.period.status = "closed"

    await record_audit_event(
        session,
        action="payroll.run.finalize",
        entity_type="payroll_run",
        entity_id=str(run.id),
        organization_id=org_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={
            "run_number": run.run_number,
            "employee_count": run.employee_count,
            "reconciled_to_finance": run.reconciled_transaction_id is not None,
        },
    )
    await session.commit()
    return _run_to_read(await _load_run(session, org_id, run.id))


# ---- Payslips (Strict Self-Access or payroll.read) ----


async def list_payslips(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    employee_id: uuid.UUID | None = None,
) -> list[PayrollPayslipRead]:
    stmt = (
        select(PayrollPayslip)
        .where(PayrollPayslip.organization_id == tenant.organization_id)
        .options(selectinload(PayrollPayslip.employee), selectinload(PayrollPayslip.period))
        .order_by(PayrollPayslip.issued_at.desc())
    )
    if "payroll.read" in tenant.permissions:
        if employee_id is not None:
            stmt = stmt.where(PayrollPayslip.employee_id == employee_id)
    elif "payroll.payslips.self_read" in tenant.permissions:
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
        if employee_id is not None and employee_id != own_emp:
            raise AuthorizationError("You may only access your own payslips.")
        stmt = stmt.where(PayrollPayslip.employee_id == own_emp)
    else:
        raise AuthorizationError("Missing payroll.read or payroll.payslips.self_read permission.")

    rows = (await session.execute(stmt)).scalars().all()
    return [
        PayrollPayslipRead(
            id=p.id,
            payslip_number=p.payslip_number,
            payroll_run_id=p.payroll_run_id,
            period_id=p.period_id,
            period_name=p.period.name if p.period else "",
            employee_id=p.employee_id,
            employee_name=f"{p.employee.first_name} {p.employee.last_name}".strip(),
            employee_code=p.employee.employee_code,
            currency=p.currency,
            gross_pay=p.gross_pay,
            total_deductions=p.total_deductions,
            net_pay=p.net_pay,
            statutory_compliance_claimed=p.statutory_compliance_claimed,
            snapshot_json=dict(p.snapshot_json or {}),
            issued_at=p.issued_at,
        )
        for p in rows
    ]
