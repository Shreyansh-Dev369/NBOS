"""Shared permission-aware Advanced Business Intelligence (BI) analytics service."""

from __future__ import annotations

import csv
import io
import uuid
from datetime import date
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.core.errors import AuthorizationError, ModuleDisabledError, ValidationError
from nbos.db.models import (
    HRAttendanceRecord,
    HREmployee,
    HRLeaveRequest,
    Task,
    Warehouse,
    WarehouseTransfer,
)
from nbos.db.repository import TenantContext
from nbos.services.crm_service import get_crm_analytics
from nbos.services.erp_service import get_erp_summary
from nbos.services.finance_service import _sanitize_csv_cell, get_finance_summary
from nbos.services.hrms_service import get_hrms_summary
from nbos.services.inventory_service import get_inventory_summary
from nbos.services.marketing_helpdesk_service import get_helpdesk_summary, get_marketing_summary
from nbos.services.payroll_service import get_payroll_summary
from nbos.services.procurement_service import get_supply_chain_overview, list_supplier_profiles
from nbos.services.project_service import get_project_overview


def _can(tenant: TenantContext, module_code: str, perm: str) -> bool:
    return module_code in tenant.enabled_modules and perm in tenant.permissions


async def get_bi_executive_report(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    date_from: date | None = None,
    date_to: date | None = None,
    department_id: uuid.UUID | None = None,
) -> dict[str, Any]:
    """Compute cross-module BI metrics strictly filtered by enabled modules and caller RBAC."""
    if date_from and date_to and date_to < date_from:
        raise ValidationError("date_to cannot precede date_from.")

    org_id = tenant.organization_id
    restricted_sections: list[str] = []

    # Validate department_id belongs to this organization (prevent cross-tenant probing)
    if department_id is not None:
        from nbos.core.errors import NotFoundError
        from nbos.db.models import ERPDepartment

        dept_exists = (
            await session.execute(
                select(ERPDepartment.id).where(
                    ERPDepartment.id == department_id,
                    ERPDepartment.organization_id == org_id,
                )
            )
        ).scalar_one_or_none()
        if dept_exists is None:
            raise NotFoundError("Department was not found in this organization.")

    finance_data: dict[str, Any] | None = None
    if _can(tenant, "finance", "finance.read"):
        fs = await get_finance_summary(session, tenant=tenant, date_from=date_from, date_to=date_to)
        finance_data = fs.model_dump(mode="json")
    else:
        restricted_sections.append("finance")

    crm_data: dict[str, Any] | None = None
    if _can(tenant, "crm", "crm.read"):
        ca = await get_crm_analytics(session, tenant=tenant)
        crm_data = ca.model_dump(mode="json")
    else:
        restricted_sections.append("crm")

    erp_data: dict[str, Any] | None = None
    if _can(tenant, "erp_core", "erp_core.read"):
        es = await get_erp_summary(session, tenant=tenant)
        erp_data = es.model_dump(mode="json")
    else:
        restricted_sections.append("erp_core")

    projects_data: dict[str, Any] | None = None
    if _can(tenant, "projects", "projects.read"):
        po = await get_project_overview(session, tenant=tenant)
        projects_data = po.model_dump(mode="json")
    else:
        restricted_sections.append("projects")

    tasks_data: dict[str, Any] | None = None
    if _can(tenant, "tasks", "tasks.read"):
        rows = (
            await session.execute(
                select(Task.status, func.count(Task.id))
                .where(Task.organization_id == org_id)
                .group_by(Task.status)
            )
        ).all()
        by_st = {str(s): int(c) for s, c in rows}
        total = sum(by_st.values())
        completed = by_st.get("completed", 0)
        tasks_data = {
            "total_tasks": total,
            "completed_tasks": completed,
            "completion_rate_percent": round((completed / total) * 100, 1) if total > 0 else 0.0,
            "by_status": by_st,
        }
    else:
        restricted_sections.append("tasks")

    hrms_data: dict[str, Any] | None = None
    if _can(tenant, "hrms", "hr.employees.read"):
        hs = await get_hrms_summary(session, tenant=tenant)
        hrms_data = hs.model_dump(mode="json")
        if department_id is not None:
            dept_emp = int(
                (
                    await session.execute(
                        select(func.count(HREmployee.id)).where(
                            HREmployee.organization_id == org_id,
                            HREmployee.department_id == department_id,
                        )
                    )
                ).scalar_one()
            )
            hrms_data["filtered_department_employees"] = dept_emp
        if "hr.attendance.read" in tenant.permissions:
            att_filters = [HRAttendanceRecord.organization_id == org_id]
            if department_id is not None:
                att_filters.append(HREmployee.department_id == department_id)
            if date_from:
                att_filters.append(HRAttendanceRecord.attendance_date >= date_from)
            if date_to:
                att_filters.append(HRAttendanceRecord.attendance_date <= date_to)
            att_stmt = select(HRAttendanceRecord.status, func.count(HRAttendanceRecord.id))
            if department_id is not None:
                att_stmt = att_stmt.join(
                    HREmployee, HREmployee.id == HRAttendanceRecord.employee_id
                )
            att_rows = (
                await session.execute(
                    att_stmt.where(*att_filters).group_by(HRAttendanceRecord.status)
                )
            ).all()
            hrms_data["attendance_breakdown"] = {str(s): int(c) for s, c in att_rows}
        if "hr.leave.read" in tenant.permissions:
            lv_filters = [HRLeaveRequest.organization_id == org_id]
            if department_id is not None:
                lv_filters.append(HREmployee.department_id == department_id)
            if date_from:
                lv_filters.append(HRLeaveRequest.end_date >= date_from)
            if date_to:
                lv_filters.append(HRLeaveRequest.start_date <= date_to)
            lv_stmt = select(HRLeaveRequest.status, func.count(HRLeaveRequest.id))
            if department_id is not None:
                lv_stmt = lv_stmt.join(HREmployee, HREmployee.id == HRLeaveRequest.employee_id)
            lv_rows = (
                await session.execute(lv_stmt.where(*lv_filters).group_by(HRLeaveRequest.status))
            ).all()
            hrms_data["leave_breakdown"] = {str(s): int(c) for s, c in lv_rows}
    else:
        restricted_sections.append("hrms")

    # Payroll is strictly gated: omitted completely without payroll.read!
    payroll_data: dict[str, Any] | None = None
    if _can(tenant, "payroll", "payroll.read"):
        ps = await get_payroll_summary(session, tenant=tenant)
        payroll_data = ps.model_dump(mode="json")
    else:
        restricted_sections.append("payroll")

    inventory_data: dict[str, Any] | None = None
    if _can(tenant, "inventory", "inventory.read"):
        ins = await get_inventory_summary(session, tenant=tenant)
        inventory_data = ins.model_dump(mode="json")
    else:
        restricted_sections.append("inventory")

    warehouse_data: dict[str, Any] | None = None
    if _can(tenant, "warehouse", "warehouse.read"):
        wh_cnt = int(
            (
                await session.execute(
                    select(func.count(Warehouse.id)).where(Warehouse.organization_id == org_id)
                )
            ).scalar_one()
        )
        tr_rows = (
            await session.execute(
                select(WarehouseTransfer.status, func.count(WarehouseTransfer.id))
                .where(WarehouseTransfer.organization_id == org_id)
                .group_by(WarehouseTransfer.status)
            )
        ).all()
        warehouse_data = {
            "warehouse_count": wh_cnt,
            "transfers_by_status": {str(s): int(c) for s, c in tr_rows},
        }
    else:
        restricted_sections.append("warehouse")

    procurement_data: dict[str, Any] | None = None
    if _can(tenant, "procurement", "procurement.read"):
        sups = await list_supplier_profiles(session, tenant=tenant)
        total_spend = sum((s.total_spend for s in sups), Decimal("0.00"))
        procurement_data = {
            "supplier_count": len(sups),
            "total_po_count": sum(s.total_purchase_orders for s in sups),
            "delayed_po_count": sum(s.delayed_purchase_orders for s in sups),
            "total_supplier_spend": str(total_spend),
            "top_suppliers": [
                {
                    "vendor_code": s.vendor_code,
                    "vendor_name": s.vendor_name,
                    "total_spend": str(s.total_spend),
                    "total_purchase_orders": s.total_purchase_orders,
                    "delayed_purchase_orders": s.delayed_purchase_orders,
                }
                for s in sorted(sups, key=lambda x: x.total_spend, reverse=True)[:5]
            ],
        }
    else:
        restricted_sections.append("procurement")

    supply_chain_data: dict[str, Any] | None = None
    if _can(tenant, "supply_chain", "supply_chain.read"):
        sco = await get_supply_chain_overview(session, tenant=tenant)
        supply_chain_data = sco.model_dump(mode="json")
    else:
        restricted_sections.append("supply_chain")

    marketing_data: dict[str, Any] | None = None
    if _can(tenant, "marketing", "marketing.read"):
        ms = await get_marketing_summary(session, tenant=tenant)
        marketing_data = ms.model_dump(mode="json")
    else:
        restricted_sections.append("marketing")

    helpdesk_data: dict[str, Any] | None = None
    if _can(tenant, "helpdesk", "helpdesk.read"):
        hds = await get_helpdesk_summary(session, tenant=tenant)
        helpdesk_data = hds.model_dump(mode="json")
    else:
        restricted_sections.append("helpdesk")

    return {
        "filters": {
            "date_from": date_from.isoformat() if date_from else None,
            "date_to": date_to.isoformat() if date_to else None,
            "department_id": str(department_id) if department_id else None,
        },
        "finance": finance_data,
        "crm": crm_data,
        "erp_core": erp_data,
        "projects": projects_data,
        "tasks": tasks_data,
        "hrms": hrms_data,
        "payroll": payroll_data,
        "inventory": inventory_data,
        "warehouse": warehouse_data,
        "procurement": procurement_data,
        "supply_chain": supply_chain_data,
        "marketing": marketing_data,
        "helpdesk": helpdesk_data,
        "restricted_or_disabled_sections": restricted_sections,
        "data_integrity_note": (
            "All metrics are computed live from authorized database records. "
            "Disabled or unauthorized sections are omitted and never substituted with zeros."
        ),
    }


async def export_bi_csv(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    section: str,
    date_from: date | None = None,
    date_to: date | None = None,
    department_id: uuid.UUID | None = None,
) -> tuple[str, str]:
    section_norm = section.strip().lower()
    perm_map: dict[str, tuple[str, str]] = {
        "executive": ("bi", "bi.read"),
        "procurement": ("procurement", "procurement.read"),
        "payroll": ("payroll", "payroll.read"),
        "inventory": ("inventory", "inventory.read"),
    }
    if section_norm not in perm_map:
        raise ValidationError(f"Unsupported BI export section '{section}'.")
    req_mod, req_perm = perm_map[section_norm]
    if req_mod not in tenant.enabled_modules:
        raise ModuleDisabledError(f"Module '{req_mod}' is not enabled for this organization.")
    if req_perm not in tenant.permissions:
        raise AuthorizationError(f"Exporting '{section_norm}' requires '{req_perm}'.")

    report = await get_bi_executive_report(
        session,
        tenant=tenant,
        date_from=date_from,
        date_to=date_to,
        department_id=department_id,
    )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["section", "metric", "value"])

    def _emit_dict(sec: str, data: dict[str, Any] | None) -> None:
        if not data:
            return
        for k, v in data.items():
            if isinstance(v, (dict, list)):
                continue
            writer.writerow(
                [_sanitize_csv_cell(sec), _sanitize_csv_cell(k), _sanitize_csv_cell(str(v))]
            )

    if section_norm == "executive":
        for sec in (
            "finance",
            "crm",
            "erp_core",
            "projects",
            "tasks",
            "hrms",
            "payroll",
            "inventory",
            "warehouse",
            "procurement",
            "supply_chain",
            "marketing",
            "helpdesk",
        ):
            _emit_dict(sec, report.get(sec))
    else:
        _emit_dict(section_norm, report.get(section_norm))

    return f"nbos-bi-{section_norm}.csv", buf.getvalue()
