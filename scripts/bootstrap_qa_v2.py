"""Idempotent NBOS V2 QA workspace extender.

Preserves the existing Prompt 09 QA account (`qa.owner@nbos-qa.example`), password (`.env.qa`),
organization (`nbos-qa-workspace`), and all V1 synthetic data untouched.

Actions performed idempotently on `nbos_qa`:
1. Seeds canonical V2 modules & permissions (`ensure_catalog_seeded`).
2. Syncs system roles (`sync_system_roles_for_org`) so `owner` receives all V2 permissions.
3. Enables all 9 V2 modules in dependency order for `nbos-qa-workspace`.
4. Populates realistic synthetic test records across HRMS, Payroll, Inventory, Warehouse,
   Procurement, Supply Chain, Marketing, and Helpdesk (zero duplicate records on re-run).
"""

from __future__ import annotations

import asyncio
import os
import sys
from datetime import date, datetime, timedelta, UTC
from decimal import Decimal
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import selectinload

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "apps" / "api" / "src"))

from nbos.db.models import (
    CRMLead,
    ERPCustomer,
    ERPDepartment,
    ERPProduct,
    ERPVendor,
    HREmployee,
    HRJobOpening,
    HRLeaveType,
    HelpdeskTicket,
    MarketingCampaign,
    Membership,
    Organization,
    OrganizationModule,
    PayrollPeriod,
    PayrollRuleSet,
    PayrollRun,
    PurchaseOrder,
    Role,
    RolePermission,
    SupplyChainShipment,
    User,
    Warehouse,
    WarehouseTransfer,
)
from nbos.db.repository import TenantContext
from nbos.db.session import create_engine_and_sessionmaker
from nbos.schemas.erp import ERPDepartmentCreate, ERPProductCreate, ERPVendorCreate
from nbos.schemas.hrms import (
    HRAttendanceCheckInRequest,
    HRAttendanceCheckOutRequest,
    HRCandidateCreate,
    HRDesignationCreate,
    HREmployeeCreate,
    HRJobApplicationCreate,
    HRJobOpeningCreate,
    HRLeaveBalanceUpsert,
    HRLeaveRequestCreate,
    HRLeaveTypeCreate,
    HRTeamCreate,
)
from nbos.schemas.inventory import (
    InventoryMovementCreate,
    InventoryProductPolicyUpdate,
    InventoryReservationCreate,
    WarehouseCreate,
    WarehouseLocationCreate,
    WarehouseTransferCreate,
    WarehouseZoneCreate,
)
from nbos.schemas.marketing_helpdesk import (
    HelpdeskCommentCreate,
    HelpdeskSLACreate,
    HelpdeskTicketCreate,
    MarketingAttributionCreate,
    MarketingCampaignCreate,
    MarketingExpenseCreate,
    MarketingSegmentCreate,
)
from nbos.schemas.payroll import (
    PayrollCompensationCreate,
    PayrollComponentCreate,
    PayrollPeriodCreate,
    PayrollRuleSetCreate,
    PayrollRunCreate,
    PayrollRunDecisionRequest,
    PayrollStructureCreate,
    PayrollStructureItemInput,
)
from nbos.schemas.platform import ModuleConfigureRequest
from nbos.schemas.procurement import (
    GoodsReceiptCreate,
    GRNItemInput,
    POItemInput,
    PurchaseOrderCreate,
    PurchaseRequestCreate,
    PRItemInput,
    SupplierInvoiceCreate,
    SupplyChainExceptionCreate,
    SupplyChainShipmentCreate,
)
from nbos.services.catalog_seed import ensure_catalog_seeded
from nbos.services.erp_service import create_department, create_product, create_vendor
from nbos.services.hrms_service import (
    attendance_check_in,
    attendance_check_out,
    create_application,
    create_candidate,
    create_designation,
    create_employee,
    create_job_opening,
    create_leave_request,
    create_leave_type,
    create_team,
    decide_leave_request,
    upsert_leave_balance,
)
from nbos.services.inventory_service import (
    apply_stock_movement,
    approve_transfer,
    create_reservation,
    create_transfer,
    create_warehouse,
    create_warehouse_location,
    create_warehouse_zone,
    dispatch_transfer,
    update_product_inventory_policy,
)
from nbos.services.marketing_helpdesk_service import (
    add_ticket_comment,
    attribute_lead_to_campaign,
    create_campaign,
    create_campaign_expense,
    create_segment,
    create_sla_policy,
    create_ticket,
)
from nbos.services.module_service import configure_module
from nbos.services.organization_service import sync_system_roles_for_org
from nbos.services.payroll_service import (
    create_compensation,
    create_component,
    create_payroll_run,
    create_period,
    create_rule_set,
    create_structure,
    decide_payroll_run,
    finalize_payroll_run,
    submit_payroll_run,
)
from nbos.services.procurement_service import (
    approve_purchase_order,
    create_exception,
    create_purchase_order,
    create_purchase_request,
    create_shipment,
    create_supplier_invoice,
    reconcile_supplier_invoice,
    record_goods_receipt,
)

V2_ENABLE_ORDER = (
    "hrms",
    "payroll",
    "inventory",
    "warehouse",
    "procurement",
    "supply_chain",
    "marketing",
    "helpdesk",
    "bi",
)


async def extend_qa_workspace(database_url: str, qa_email: str, qa_org_slug: str) -> dict[str, object]:
    engine, factory = create_engine_and_sessionmaker(database_url)
    try:
        async with factory() as session:
            await ensure_catalog_seeded(session)
            org = (
                await session.execute(select(Organization).where(Organization.slug == qa_org_slug))
            ).scalar_one()
            user = (
                await session.execute(select(User).where(User.email == qa_email))
            ).scalar_one()
            await sync_system_roles_for_org(session, organization_id=org.id)
            await session.commit()

            membership = (
                await session.execute(
                    select(Membership)
                    .where(Membership.organization_id == org.id, Membership.user_id == user.id)
                    .options(
                        selectinload(Membership.role)
                        .selectinload(Role.role_permissions)
                        .selectinload(RolePermission.permission)
                    )
                )
            ).scalar_one()
            perms = frozenset(rp.permission.code for rp in membership.role.role_permissions)

            # Build mutable helper to refresh enabled_modules
            async def _tenant() -> TenantContext:
                mods = (
                    await session.execute(
                        select(OrganizationModule.module_code).where(
                            OrganizationModule.organization_id == org.id,
                            OrganizationModule.enabled.is_(True),
                        )
                    )
                ).scalars().all()
                return TenantContext(
                    organization_id=org.id,
                    organization_slug=org.slug,
                    organization_name=org.name,
                    user_id=user.id,
                    membership_id=membership.id,
                    role_id=membership.role_id,
                    role_slug=membership.role.slug,
                    permissions=perms,
                    enabled_modules=frozenset(mods),
                    organization_timezone=org.timezone or "UTC",
                )

            tenant = await _tenant()
            for mod in V2_ENABLE_ORDER:
                if mod not in tenant.enabled_modules:
                    await configure_module(
                        session,
                        tenant=tenant,
                        module_code=mod,
                        payload=ModuleConfigureRequest(enabled=True),
                        ip_address="127.0.0.1",
                    )
                    tenant = await _tenant()

            # Ensure Departments
            dept = (
                await session.execute(
                    select(ERPDepartment).where(
                        ERPDepartment.organization_id == org.id, ERPDepartment.code == "OPS"
                    )
                )
            ).scalar_one_or_none()
            if dept is None:
                dept = await create_department(
                    session,
                    tenant=tenant,
                    payload=ERPDepartmentCreate(code="OPS", name="Enterprise Operations"),
                    ip_address="127.0.0.1",
                )
            eng_dept = (
                await session.execute(
                    select(ERPDepartment).where(
                        ERPDepartment.organization_id == org.id, ERPDepartment.code == "ENG"
                    )
                )
            ).scalar_one_or_none()
            if eng_dept is None:
                eng_dept = await create_department(
                    session,
                    tenant=tenant,
                    payload=ERPDepartmentCreate(code="ENG", name="Engineering"),
                    ip_address="127.0.0.1",
                )

            # ---- HRMS synthetic data ----
            existing_emp = (
                await session.execute(
                    select(HREmployee).where(
                        HREmployee.organization_id == org.id,
                        HREmployee.employee_code == "EMP-QA-001",
                    )
                )
            ).scalar_one_or_none()
            if existing_emp is None:
                team = await create_team(
                    session,
                    tenant=tenant,
                    payload=HRTeamCreate(code="PLAT", name="Platform Core", department_id=eng_dept.id),
                    ip_address="127.0.0.1",
                )
                desig = await create_designation(
                    session,
                    tenant=tenant,
                    payload=HRDesignationCreate(code="SE-SR", title="Senior Engineer", level="IC4"),
                    ip_address="127.0.0.1",
                )
                e1 = await create_employee(
                    session,
                    tenant=tenant,
                    payload=HREmployeeCreate(
                        employee_code="EMP-QA-001",
                        user_id=user.id,
                        first_name="Aarav",
                        last_name="Narayana",
                        work_email=qa_email,
                        job_title="Head of Operations",
                        department_id=dept.id,
                        joining_date=date(2025, 1, 15),
                        timezone="UTC",
                        national_id_masked="XXXX-QA01",
                    ),
                    ip_address="127.0.0.1",
                )
                e2 = await create_employee(
                    session,
                    tenant=tenant,
                    payload=HREmployeeCreate(
                        employee_code="EMP-QA-002",
                        first_name="Priya",
                        last_name="Sharma",
                        work_email="priya.sharma@nbos-qa.example",
                        job_title="Senior Engineer",
                        department_id=eng_dept.id,
                        team_id=team.id,
                        designation_id=desig.id,
                        manager_employee_id=e1.id,
                        joining_date=date(2025, 6, 1),
                        timezone="UTC",
                    ),
                    ip_address="127.0.0.1",
                )
                # Attendance
                ci = datetime.now(UTC) - timedelta(hours=8, minutes=30)
                await attendance_check_in(
                    session,
                    tenant=tenant,
                    payload=HRAttendanceCheckInRequest(employee_id=e2.id, check_in_at=ci),
                    ip_address="127.0.0.1",
                )
                await attendance_check_out(
                    session,
                    tenant=tenant,
                    payload=HRAttendanceCheckOutRequest(
                        employee_id=e2.id, check_out_at=datetime.now(UTC), break_minutes=30
                    ),
                    ip_address="127.0.0.1",
                )
                # Leave
                lt = (
                    await session.execute(
                        select(HRLeaveType).where(
                            HRLeaveType.organization_id == org.id, HRLeaveType.code == "ANNUAL"
                        )
                    )
                ).scalar_one_or_none()
                if lt is None:
                    lt = await create_leave_type(
                        session,
                        tenant=tenant,
                        payload=HRLeaveTypeCreate(
                            code="ANNUAL", name="Annual Leave", default_annual_days=Decimal("18.00")
                        ),
                        ip_address="127.0.0.1",
                    )
                await upsert_leave_balance(
                    session,
                    tenant=tenant,
                    payload=HRLeaveBalanceUpsert(
                        employee_id=e2.id,
                        leave_type_id=lt.id,
                        year=date.today().year,
                        allocated_days=Decimal("18.00"),
                    ),
                    ip_address="127.0.0.1",
                )
                lreq = await create_leave_request(
                    session,
                    tenant=tenant,
                    payload=HRLeaveRequestCreate(
                        employee_id=e2.id,
                        leave_type_id=lt.id,
                        start_date=date.today() + timedelta(days=10),
                        end_date=date.today() + timedelta(days=11),
                        reason="Planned family leave (QA sample)",
                    ),
                    ip_address="127.0.0.1",
                )
                _ = lreq
                # Recruitment
                existing_job = (
                    await session.execute(
                        select(HRJobOpening).where(
                            HRJobOpening.organization_id == org.id, HRJobOpening.code == "JOB-QA-01"
                        )
                    )
                ).scalar_one_or_none()
                if existing_job is None:
                    job = await create_job_opening(
                        session,
                        tenant=tenant,
                        payload=HRJobOpeningCreate(
                            code="JOB-QA-01",
                            title="Supply Chain Coordinator",
                            department_id=dept.id,
                            location="Hybrid",
                            headcount=1,
                            description="Coordinate inbound POs and warehouse stock transfers.",
                        ),
                        ip_address="127.0.0.1",
                    )
                    cand = await create_candidate(
                        session,
                        tenant=tenant,
                        payload=HRCandidateCreate(
                            full_name="Rohan Patel",
                            email="rohan.patel@candidate.example",
                            source="referral",
                        ),
                        ip_address="127.0.0.1",
                    )
                    await create_application(
                        session,
                        tenant=tenant,
                        payload=HRJobApplicationCreate(job_opening_id=job.id, candidate_id=cand.id),
                        ip_address="127.0.0.1",
                    )

            # Re-fetch employees
            emps = (
                await session.execute(
                    select(HREmployee).where(HREmployee.organization_id == org.id)
                )
            ).scalars().all()

            # ---- Payroll synthetic data ----
            existing_run = (
                await session.execute(
                    select(PayrollRun).where(PayrollRun.organization_id == org.id)
                )
            ).scalar_one_or_none()
            if existing_run is None and emps:
                rs = (
                    await session.execute(
                        select(PayrollRuleSet).where(
                            PayrollRuleSet.organization_id == org.id,
                            PayrollRuleSet.jurisdiction_code == "GENERIC",
                        )
                    )
                ).scalar_one_or_none()
                if rs is None:
                    rs = await create_rule_set(
                        session,
                        tenant=tenant,
                        payload=PayrollRuleSetCreate(
                            name="Generic QA Rules (Non-Statutory)",
                            jurisdiction_code="GENERIC",
                            version="1.0.0",
                            effective_from=date(2026, 1, 1),
                            source_reference="QA org-defined illustrative 5% savings deduction",
                            rules_json={
                                "configured_deductions": [
                                    {"label": "Org Savings Deduction", "percent_of_gross": "5.00"}
                                ]
                            },
                        ),
                        ip_address="127.0.0.1",
                    )
                comp_e = await create_component(
                    session,
                    tenant=tenant,
                    payload=PayrollComponentCreate(
                        code="ALLOW",
                        name="Operations Allowance",
                        kind="earning",
                        calc_method="fixed",
                        default_amount=Decimal("250.00"),
                    ),
                    ip_address="127.0.0.1",
                )
                struct = await create_structure(
                    session,
                    tenant=tenant,
                    payload=PayrollStructureCreate(
                        code="STD-MONTHLY",
                        name="Standard Monthly",
                        currency="USD",
                        items=[PayrollStructureItemInput(component_id=comp_e.id)],
                    ),
                    ip_address="127.0.0.1",
                )
                for idx, emp in enumerate(emps[:2]):
                    await create_compensation(
                        session,
                        tenant=tenant,
                        payload=PayrollCompensationCreate(
                            employee_id=emp.id,
                            salary_structure_id=struct.id,
                            base_salary=Decimal("6000.00" if idx == 0 else "4800.00"),
                            currency="USD",
                            bank_account_last4="1001" if idx == 0 else "1002",
                            effective_from=date(2026, 1, 1),
                        ),
                        ip_address="127.0.0.1",
                    )
                period = (
                    await session.execute(
                        select(PayrollPeriod).where(
                            PayrollPeriod.organization_id == org.id,
                            PayrollPeriod.code == "2026-11",
                        )
                    )
                ).scalar_one_or_none()
                if period is None:
                    period = await create_period(
                        session,
                        tenant=tenant,
                        payload=PayrollPeriodCreate(
                            code="2026-11",
                            name="November 2026",
                            start_date=date(2026, 11, 1),
                            end_date=date(2026, 11, 30),
                            pay_date=date(2026, 11, 30),
                        ),
                        ip_address="127.0.0.1",
                    )
                run = await create_payroll_run(
                    session,
                    tenant=tenant,
                    payload=PayrollRunCreate(
                        period_id=period.id,
                        rule_set_id=rs.id,
                        idempotency_key="qa-v2-nov-2026",
                        notes="Synthetic QA payroll run (non-statutory generic rules)",
                    ),
                    ip_address="127.0.0.1",
                )
                await submit_payroll_run(session, tenant=tenant, run_id=run.id, ip_address="127.0.0.1")
                await decide_payroll_run(
                    session,
                    tenant=tenant,
                    run_id=run.id,
                    payload=PayrollRunDecisionRequest(decision="approve"),
                    ip_address="127.0.0.1",
                )
                await finalize_payroll_run(
                    session,
                    tenant=tenant,
                    run_id=run.id,
                    post_to_finance=True,
                    ip_address="127.0.0.1",
                )

            # ---- Inventory & Warehouse synthetic data ----
            wh_main = (
                await session.execute(
                    select(Warehouse).where(
                        Warehouse.organization_id == org.id, Warehouse.code == "WH-MAIN"
                    )
                )
            ).scalar_one_or_none()
            if wh_main is None:
                wh_main = await create_warehouse(
                    session,
                    tenant=tenant,
                    payload=WarehouseCreate(
                        code="WH-MAIN",
                        name="Central Fulfillment Hub",
                        city="Bengaluru",
                        country="India",
                        is_default=True,
                    ),
                    ip_address="127.0.0.1",
                )
                z = await create_warehouse_zone(
                    session,
                    tenant=tenant,
                    warehouse_id=wh_main.id,
                    payload=WarehouseZoneCreate(code="Z-PICK", name="Picking Zone", zone_type="picking"),
                    ip_address="127.0.0.1",
                )
                await create_warehouse_location(
                    session,
                    tenant=tenant,
                    warehouse_id=wh_main.id,
                    payload=WarehouseLocationCreate(zone_id=z.id, code="A-01-B1", aisle="A", rack="01", bin_label="B1"),
                    ip_address="127.0.0.1",
                )
            wh_west = (
                await session.execute(
                    select(Warehouse).where(
                        Warehouse.organization_id == org.id, Warehouse.code == "WH-WEST"
                    )
                )
            ).scalar_one_or_none()
            if wh_west is None:
                wh_west = await create_warehouse(
                    session,
                    tenant=tenant,
                    payload=WarehouseCreate(
                        code="WH-WEST",
                        name="West Regional Depot",
                        city="Mumbai",
                        country="India",
                    ),
                    ip_address="127.0.0.1",
                )

            prod = (
                await session.execute(
                    select(ERPProduct).where(
                        ERPProduct.organization_id == org.id, ERPProduct.track_inventory.is_(True)
                    )
                )
            ).scalars().first()
            if prod is None:
                prod = await create_product(
                    session,
                    tenant=tenant,
                    payload=ERPProductCreate(
                        sku="QA-SENSOR-100",
                        name="Industrial IoT Node",
                        unit_price=Decimal("250.00"),
                        cost_price=Decimal("120.00"),
                        track_inventory=True,
                    ),
                    ip_address="127.0.0.1",
                )
            await update_product_inventory_policy(
                session,
                tenant=tenant,
                product_id=prod.id,
                payload=InventoryProductPolicyUpdate(
                    min_stock_level=Decimal("10.000"),
                    reorder_point=Decimal("15.000"),
                    reorder_quantity=Decimal("25.000"),
                ),
                ip_address="127.0.0.1",
            )
            await apply_stock_movement(
                session,
                tenant=tenant,
                payload=InventoryMovementCreate(
                    product_id=prod.id,
                    warehouse_id=wh_main.id,
                    movement_type="opening_stock",
                    quantity_delta=Decimal("40.000"),
                    unit_cost=Decimal("120.00"),
                    idempotency_key="qa-v2-opening-stock-1",
                    notes="V2 QA opening stock balance",
                ),
                ip_address="127.0.0.1",
            )

            existing_tr = (
                await session.execute(
                    select(WarehouseTransfer).where(WarehouseTransfer.organization_id == org.id)
                )
            ).scalar_one_or_none()
            if existing_tr is None:
                await create_reservation(
                    session,
                    tenant=tenant,
                    payload=InventoryReservationCreate(
                        product_id=prod.id,
                        warehouse_id=wh_main.id,
                        quantity=Decimal("3.000"),
                        reference_type="sale_order",
                        reference_id="QA-SO-REF",
                        notes="QA reservation sample",
                    ),
                    ip_address="127.0.0.1",
                )
                tr = await create_transfer(
                    session,
                    tenant=tenant,
                    payload=WarehouseTransferCreate(
                        source_warehouse_id=wh_main.id,
                        destination_warehouse_id=wh_west.id,
                        notes="QA in-transit stock transfer sample",
                        items=[{"product_id": prod.id, "requested_qty": Decimal("5.000")}],
                    ),
                    ip_address="127.0.0.1",
                )
                await approve_transfer(session, tenant=tenant, transfer_id=tr.id, ip_address="127.0.0.1")
                await dispatch_transfer(session, tenant=tenant, transfer_id=tr.id, ip_address="127.0.0.1")

            # ---- Procurement & Supply Chain synthetic data ----
            vendor = (
                await session.execute(
                    select(ERPVendor).where(ERPVendor.organization_id == org.id)
                )
            ).scalars().first()
            if vendor is None:
                vendor = await create_vendor(
                    session,
                    tenant=tenant,
                    payload=ERPVendorCreate(vendor_code="VND-QA-1", name="Precision Supplies Ltd"),
                    ip_address="127.0.0.1",
                )
            existing_po = (
                await session.execute(
                    select(PurchaseOrder).where(PurchaseOrder.organization_id == org.id)
                )
            ).scalar_one_or_none()
            if existing_po is None:
                await create_purchase_request(
                    session,
                    tenant=tenant,
                    payload=PurchaseRequestCreate(
                        title="Q1 Replenishment Requisition",
                        department_id=dept.id,
                        items=[
                            PRItemInput(
                                product_id=prod.id,
                                description=prod.name,
                                quantity=Decimal("10.000"),
                                estimated_unit_cost=Decimal("120.00"),
                            )
                        ],
                    ),
                    ip_address="127.0.0.1",
                )
                po = await create_purchase_order(
                    session,
                    tenant=tenant,
                    payload=PurchaseOrderCreate(
                        vendor_id=vendor.id,
                        warehouse_id=wh_main.id,
                        expected_delivery_date=date.today() - timedelta(days=2),
                        notes="QA delayed PO sample for supply chain alerting",
                        items=[
                            POItemInput(
                                product_id=prod.id,
                                description=prod.name,
                                quantity=Decimal("12.000"),
                                unit_cost=Decimal("118.00"),
                                tax_rate_percent=Decimal("5.00"),
                            )
                        ],
                    ),
                    ip_address="127.0.0.1",
                )
                await approve_purchase_order(session, tenant=tenant, po_id=po.id, ip_address="127.0.0.1")
                await record_goods_receipt(
                    session,
                    tenant=tenant,
                    payload=GoodsReceiptCreate(
                        purchase_order_id=po.id,
                        warehouse_id=wh_main.id,
                        items=[GRNItemInput(po_item_id=po.items[0].id, received_qty=Decimal("6.000"))],
                        notes="Partial QA receipt",
                    ),
                    ip_address="127.0.0.1",
                )
                sinv = await create_supplier_invoice(
                    session,
                    tenant=tenant,
                    payload=SupplierInvoiceCreate(
                        invoice_number="VND-INV-QA-01",
                        vendor_id=vendor.id,
                        purchase_order_id=po.id,
                        invoice_date=date.today(),
                        due_date=date.today() + timedelta(days=30),
                        amount=Decimal("743.40"),
                    ),
                    ip_address="127.0.0.1",
                )
                await reconcile_supplier_invoice(
                    session, tenant=tenant, invoice_id=sinv.id, ip_address="127.0.0.1"
                )
                existing_shp = (
                    await session.execute(
                        select(SupplyChainShipment).where(
                            SupplyChainShipment.organization_id == org.id
                        )
                    )
                ).scalar_one_or_none()
                if existing_shp is None:
                    await create_shipment(
                        session,
                        tenant=tenant,
                        payload=SupplyChainShipmentCreate(
                            purchase_order_id=po.id,
                            carrier_name="Internal Fleet (manual)",
                            tracking_number="QA-TRK-001",
                            status="delayed",
                            expected_date=date.today() - timedelta(days=2),
                        ),
                        ip_address="127.0.0.1",
                    )
                    await create_exception(
                        session,
                        tenant=tenant,
                        payload=SupplyChainExceptionCreate(
                            exception_type="delay",
                            severity="high",
                            title="Supplier partial delivery overdue",
                            description="Remaining 6 units awaiting dispatch confirmation.",
                            purchase_order_id=po.id,
                            product_id=prod.id,
                        ),
                        ip_address="127.0.0.1",
                    )

            # ---- Marketing synthetic data ----
            existing_camp = (
                await session.execute(
                    select(MarketingCampaign).where(MarketingCampaign.organization_id == org.id)
                )
            ).scalar_one_or_none()
            if existing_camp is None:
                camp = await create_campaign(
                    session,
                    tenant=tenant,
                    payload=MarketingCampaignCreate(
                        code="CMP-Q4-V2",
                        name="Enterprise Operations Launch",
                        objective="Pipeline generation",
                        channel="multi_channel",
                        status="active",
                        budget_amount=Decimal("12000.00"),
                    ),
                    ip_address="127.0.0.1",
                )
                await create_segment(
                    session,
                    tenant=tenant,
                    payload=MarketingSegmentCreate(
                        name="Mid-Market Operations Leaders",
                        description="CRM leads in manufacturing and SaaS.",
                        target_entity="leads",
                    ),
                    ip_address="127.0.0.1",
                )
                await create_campaign_expense(
                    session,
                    tenant=tenant,
                    payload=MarketingExpenseCreate(
                        campaign_id=camp.id,
                        amount=Decimal("2400.00"),
                        expense_date=date.today(),
                        vendor_name="Event Venue Partner",
                        description="Executive roundtable venue",
                    ),
                    ip_address="127.0.0.1",
                )
                lead = (
                    await session.execute(
                        select(CRMLead).where(CRMLead.organization_id == org.id)
                    )
                ).scalars().first()
                if lead is not None:
                    await attribute_lead_to_campaign(
                        session,
                        tenant=tenant,
                        payload=MarketingAttributionCreate(campaign_id=camp.id, lead_id=lead.id),
                        ip_address="127.0.0.1",
                    )

            # ---- Helpdesk synthetic data ----
            existing_tkt = (
                await session.execute(
                    select(HelpdeskTicket).where(HelpdeskTicket.organization_id == org.id)
                )
            ).scalar_one_or_none()
            if existing_tkt is None:
                await create_sla_policy(
                    session,
                    tenant=tenant,
                    payload=HelpdeskSLACreate(
                        name="High Priority Standard SLA",
                        priority="high",
                        first_response_minutes=60,
                        resolution_minutes=480,
                    ),
                    ip_address="127.0.0.1",
                )
                cust = (
                    await session.execute(
                        select(ERPCustomer).where(ERPCustomer.organization_id == org.id)
                    )
                ).scalars().first()
                tkt = await create_ticket(
                    session,
                    tenant=tenant,
                    payload=HelpdeskTicketCreate(
                        subject="Invoice line-item export clarification",
                        description="Customer requested confirmation of tax line breakdown.",
                        category="billing",
                        priority="high",
                        customer_id=cust.id if cust else None,
                    ),
                    ip_address="127.0.0.1",
                )
                await add_ticket_comment(
                    session,
                    tenant=tenant,
                    ticket_id=tkt.id,
                    payload=HelpdeskCommentCreate(
                        body="Thank you for reaching out. Our Finance team is reviewing your invoice.",
                        is_internal=False,
                    ),
                    ip_address="127.0.0.1",
                )
                await add_ticket_comment(
                    session,
                    tenant=tenant,
                    ticket_id=tkt.id,
                    payload=HelpdeskCommentCreate(
                        body="INTERNAL NOTE: Verify 10% tax rounding note before customer reply.",
                        is_internal=True,
                    ),
                    ip_address="127.0.0.1",
                )

            final_tenant = await _tenant()
            return {
                "qa_org": org.slug,
                "qa_user": user.email,
                "enabled_modules": sorted(final_tenant.enabled_modules),
                "permission_count": len(final_tenant.permissions),
            }
    finally:
        await engine.dispose()


if __name__ == "__main__":
    db_url = os.getenv(
        "DATABASE_URL",
        "postgresql+asyncpg://nbos:nbos_ci_password@127.0.0.1:5432/nbos_qa",
    )
    email = os.getenv("NBOS_QA_EMAIL", "qa.owner@nbos-qa.example")
    slug = os.getenv("NBOS_QA_ORG_SLUG", "nbos-qa-workspace")
    result = asyncio.run(extend_qa_workspace(db_url, email, slug))
    print("V2 QA workspace extended idempotently:", result)
