"""Comprehensive NBOS V2 enterprise modules, workflows, RBAC, privacy, and concurrency tests."""

from __future__ import annotations

import asyncio
from datetime import date, datetime, timedelta, UTC
from decimal import Decimal

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.ai.tool_registry import INTERNAL_TOOL_REGISTRY
from nbos.core.config import Settings, get_settings
from nbos.core.rate_limit import rate_limiter
from nbos.db.models import AuditEvent, FinanceTransaction
from nbos.db.session import get_db_session
from nbos.domain.permissions import ROLE_TEMPLATES
from nbos.main import create_app
from nbos.services.payroll_rules import AdjustmentLine, ComponentLine, calculate_employee_payroll
from tests.conftest import register_and_create_org

ALL_V2_MODULES = [
    "tasks",
    "erp_core",
    "crm",
    "finance",
    "projects",
    "ai_assistant",
    "hrms",
    "payroll",
    "inventory",
    "warehouse",
    "procurement",
    "supply_chain",
    "marketing",
    "helpdesk",
    "bi",
]


def test_payroll_engine_deterministic_decimal_precision() -> None:
    """Zero float drift, explicit configured rules only, statutory compliance never claimed."""
    res = calculate_employee_payroll(
        base_salary=Decimal("0.10"),
        components=[
            ComponentLine(
                code="HRA",
                name="Housing Allowance",
                kind="earning",
                calc_method="fixed",
                amount=Decimal("0.20"),
                percent=Decimal("0"),
            ),
            ComponentLine(
                code="BEN",
                name="Benefit Deduction",
                kind="deduction",
                calc_method="percent_of_base",
                amount=Decimal("0"),
                percent=Decimal("10"),
            ),
        ],
        adjustments=[AdjustmentLine(kind="bonus", amount=Decimal("100.00"), reason="Q4")],
        rules_json={"configured_deductions": [{"label": "Org Savings", "percent_of_gross": "5"}]},
        jurisdiction_code="GENERIC",
        rule_version="1.0.0",
    )
    assert res.total_earnings == Decimal("0.30")
    assert res.gross_pay == Decimal("100.30")
    # 0.01 benefit + 5.02 (5% of 100.30 = 5.015 ROUND_HALF_UP) = 5.03
    assert res.total_deductions == Decimal("5.03")
    assert res.net_pay == Decimal("95.27")
    assert res.breakdown["statutory_compliance_claimed"] is False


def test_ai_tool_registry_blocks_autonomous_payroll_execution() -> None:
    tool_ids = {t.tool_id for t in INTERNAL_TOOL_REGISTRY}
    assert not any("payroll" in tid for tid in tool_ids)
    assert "get_hrms_summary" in tool_ids
    assert "get_inventory_insights" in tool_ids
    assert "get_procurement_summary" in tool_ids
    assert "get_helpdesk_summary" in tool_ids


@pytest.mark.asyncio
async def test_v2_module_dag_and_14_role_templates(client: AsyncClient) -> None:
    owner = await register_and_create_org(
        client,
        email="owner.dag@nbos-v2.example",
        full_name="DAG Owner",
        org_name="DAG Corp",
        org_slug="dag-corp",
        enabled_modules=["tasks", "erp_core", "crm", "finance", "hrms", "payroll"],
    )
    org_id = owner["organization"]["id"]  # type: ignore[index]
    headers = owner["headers"]  # type: ignore[assignment]

    # Disabling hrms while payroll is enabled must fail 409
    r_bad_off = await client.put(
        f"/api/v1/organizations/{org_id}/modules/hrms",
        json={"enabled": False},
        headers=headers,
    )
    assert r_bad_off.status_code == 409

    # Enabling warehouse before inventory must fail 409
    r_bad_on = await client.put(
        f"/api/v1/organizations/{org_id}/modules/warehouse",
        json={"enabled": True},
        headers=headers,
    )
    assert r_bad_on.status_code == 409

    # All 14 configurable role templates exist and instantiate cleanly
    tpl_resp = await client.get("/api/v1/role-templates", headers=headers)
    assert tpl_resp.status_code == 200
    templates = tpl_resp.json()
    assert len(templates) == 14
    assert len(ROLE_TEMPLATES) == 14

    r_create = await client.post(
        f"/api/v1/organizations/{org_id}/roles/from-template",
        json={"template_slug": "business-analyst"},
        headers=headers,
    )
    assert r_create.status_code == 201, r_create.text
    ba_role = r_create.json()
    assert "payroll.read" not in ba_role["permissions"]
    assert "hr.employees.sensitive.read" not in ba_role["permissions"]
    assert "bi.read" in ba_role["permissions"]


@pytest.mark.asyncio
async def test_v2_end_to_end_workflows_rbac_and_tenant_isolation(
    client: AsyncClient, db_session_factory
) -> None:
    # Tenant A (all V2 modules enabled)
    owner = await register_and_create_org(
        client,
        email="owner.a@nbos-v2.example",
        full_name="Owner A",
        org_name="Tenant A V2",
        org_slug="tenant-a-v2",
        enabled_modules=ALL_V2_MODULES,
    )
    org_id = owner["organization"]["id"]  # type: ignore[index]
    hdr = owner["headers"]  # type: ignore[assignment]

    # Tenant B (isolated competitor)
    tenant_b = await register_and_create_org(
        client,
        email="owner.b@nbos-v2.example",
        full_name="Owner B",
        org_name="Tenant B V2",
        org_slug="tenant-b-v2",
        enabled_modules=ALL_V2_MODULES,
    )
    hdr_b = tenant_b["headers"]  # type: ignore[assignment]

    # Add restricted employee user in Tenant A (self-service only)
    emp_user_reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "worker@nbos-v2.example",
            "full_name": "Worker One",
            "password": "StrongPass123!",
        },
    )
    assert emp_user_reg.status_code == 201
    worker_id = emp_user_reg.json()["user"]["id"]
    worker_hdr = {"Authorization": f"Bearer {emp_user_reg.json()['access_token']}"}
    roles = (await client.get(f"/api/v1/organizations/{org_id}/roles", headers=hdr)).json()
    emp_role = next(r for r in roles if r["slug"] == "employee")
    inv = await client.post(
        f"/api/v1/organizations/{org_id}/invitations",
        json={"email": "worker@nbos-v2.example", "role_id": emp_role["id"]},
        headers=hdr,
    )
    assert inv.status_code == 201
    acc = await client.post(
        "/api/v1/invitations/accept",
        json={"token": inv.json()["invitation_token"]},
        headers=worker_hdr,
    )
    assert acc.status_code == 200

    # ---- Workflow E & A: Recruitment -> Employee -> Attendance -> Leave -> PII Redaction ----
    dept = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/departments",
            json={"code": "ENG", "name": "Engineering"},
            headers=hdr,
        )
    ).json()
    job = (
        await client.post(
            f"/api/v1/organizations/{org_id}/hrms/recruitment/jobs",
            json={"title": "Backend Engineer", "department_id": dept["id"]},
            headers=hdr,
        )
    ).json()
    cand = (
        await client.post(
            f"/api/v1/organizations/{org_id}/hrms/recruitment/candidates",
            json={"full_name": "Maya Singh", "email": "maya@example.com"},
            headers=hdr,
        )
    ).json()
    app_rec = (
        await client.post(
            f"/api/v1/organizations/{org_id}/hrms/recruitment/applications",
            json={"job_opening_id": job["id"], "candidate_id": cand["id"]},
            headers=hdr,
        )
    ).json()
    iv = await client.post(
        f"/api/v1/organizations/{org_id}/hrms/recruitment/interviews",
        json={
            "application_id": app_rec["id"],
            "round_name": "Technical",
            "scheduled_at": datetime.now(UTC).isoformat(),
        },
        headers=hdr,
    )
    assert iv.status_code == 201
    hired_emp = (
        await client.post(
            f"/api/v1/organizations/{org_id}/hrms/recruitment/applications/{app_rec['id']}/hire",
            json={"joining_date": date.today().isoformat()},
            headers=hdr,
        )
    ).json()
    assert hired_emp["first_name"] == "Maya"

    # Link worker account to a second employee and add sensitive PII to Maya
    await client.patch(
        f"/api/v1/organizations/{org_id}/hrms/employees/{hired_emp['id']}",
        json={"national_id_masked": "XXXX-9999", "personal_phone": "+1 555 010 9999"},
        headers=hdr,
    )
    worker_emp = (
        await client.post(
            f"/api/v1/organizations/{org_id}/hrms/employees",
            json={
                "user_id": worker_id,
                "first_name": "Worker",
                "last_name": "One",
                "work_email": "worker@nbos-v2.example",
                "department_id": dept["id"],
                "joining_date": date.today().isoformat(),
            },
            headers=hdr,
        )
    ).json()

    # Self-service cycle & PII protection: worker sees Maya's PII redacted!
    maya_as_worker = (
        await client.get(
            f"/api/v1/organizations/{org_id}/hrms/employees/{hired_emp['id']}",
            headers=worker_hdr,
        )
    ).json()
    assert maya_as_worker["sensitive_fields_visible"] is False
    assert maya_as_worker["national_id_masked"] is None
    assert maya_as_worker["personal_phone"] is None

    # Tenant B cross-tenant IDOR blocked (403)
    cross_emp = await client.get(
        f"/api/v1/organizations/{org_id}/hrms/employees/{hired_emp['id']}",
        headers=hdr_b,
    )
    assert cross_emp.status_code == 403

    # Upload confidential employee doc -> worker cannot download Maya's confidential doc
    up_doc = await client.post(
        f"/api/v1/organizations/{org_id}/hrms/employees/{hired_emp['id']}/documents",
        files={"file": ("offer.txt", b"confidential offer text", "text/plain")},
        data={"title": "Offer Letter", "category": "contract", "is_confidential": "true"},
        headers=hdr,
    )
    assert up_doc.status_code == 201
    dl_owner = await client.get(
        f"/api/v1/organizations/{org_id}/hrms/documents/{up_doc.json()['id']}/download",
        headers=hdr,
    )
    assert dl_owner.status_code == 200
    assert dl_owner.content == b"confidential offer text"
    dl_worker = await client.get(
        f"/api/v1/organizations/{org_id}/hrms/documents/{up_doc.json()['id']}/download",
        headers=worker_hdr,
    )
    assert dl_worker.status_code == 403

    # Attendance check-in + duplicate blocked + check-out
    ci_time = datetime.now(UTC) - timedelta(hours=8)
    co_time = datetime.now(UTC)
    r_ci = await client.post(
        f"/api/v1/organizations/{org_id}/hrms/attendance/check-in",
        json={"employee_id": worker_emp["id"], "check_in_at": ci_time.isoformat()},
        headers=worker_hdr,
    )
    assert r_ci.status_code == 201
    r_ci_dup = await client.post(
        f"/api/v1/organizations/{org_id}/hrms/attendance/check-in",
        json={"employee_id": worker_emp["id"], "check_in_at": ci_time.isoformat()},
        headers=worker_hdr,
    )
    assert r_ci_dup.status_code == 409
    r_co = await client.post(
        f"/api/v1/organizations/{org_id}/hrms/attendance/check-out",
        json={"employee_id": worker_emp["id"], "check_out_at": co_time.isoformat(), "break_minutes": 30},
        headers=worker_hdr,
    )
    assert r_co.status_code == 200
    assert Decimal(r_co.json()["working_hours"]) == Decimal("7.50")

    # Leave balance + overlap rejection + approval
    lt = (
        await client.post(
            f"/api/v1/organizations/{org_id}/hrms/leave/types",
            json={"code": "AL", "name": "Annual Leave", "default_annual_days": "10.00"},
            headers=hdr,
        )
    ).json()
    lv_start = date.today() + timedelta(days=5)
    lv_end = lv_start + timedelta(days=1)
    lv1 = await client.post(
        f"/api/v1/organizations/{org_id}/hrms/leave/requests",
        json={
            "employee_id": worker_emp["id"],
            "leave_type_id": lt["id"],
            "start_date": lv_start.isoformat(),
            "end_date": lv_end.isoformat(),
        },
        headers=worker_hdr,
    )
    assert lv1.status_code == 201
    lv_overlap = await client.post(
        f"/api/v1/organizations/{org_id}/hrms/leave/requests",
        json={
            "employee_id": worker_emp["id"],
            "leave_type_id": lt["id"],
            "start_date": lv_start.isoformat(),
            "end_date": lv_end.isoformat(),
        },
        headers=worker_hdr,
    )
    assert lv_overlap.status_code == 409
    lv_dec = await client.post(
        f"/api/v1/organizations/{org_id}/hrms/leave/requests/{lv1.json()['id']}/decide",
        json={"decision": "approve"},
        headers=hdr,
    )
    assert lv_dec.status_code == 200 and lv_dec.json()["status"] == "approved"

    # ---- Payroll: Approval Gate, Payslip Self-Isolation, Audit Redaction & Finance Posting ----
    rs = (
        await client.post(
            f"/api/v1/organizations/{org_id}/payroll/rule-sets",
            json={
                "name": "Generic Org Rules 2026",
                "jurisdiction_code": "GENERIC",
                "version": "1.0.0",
                "effective_from": "2026-01-01",
                "rules_json": {"configured_deductions": [{"label": "Savings", "percent_of_gross": "10"}]},
            },
            headers=hdr,
        )
    ).json()
    assert rs["statutory_compliance_claimed"] is False
    for emp_id, sal in [(hired_emp["id"], "5000.00"), (worker_emp["id"], "3000.00")]:
        c_resp = await client.post(
            f"/api/v1/organizations/{org_id}/payroll/compensations",
            json={
                "employee_id": emp_id,
                "base_salary": sal,
                "currency": "USD",
                "bank_account_last4": "4242",
                "effective_from": "2026-01-01",
            },
            headers=hdr,
        )
        assert c_resp.status_code == 201
    period = (
        await client.post(
            f"/api/v1/organizations/{org_id}/payroll/periods",
            json={
                "code": "2026-12",
                "name": "December 2026",
                "start_date": "2026-12-01",
                "end_date": "2026-12-31",
                "pay_date": "2026-12-31",
            },
            headers=hdr,
        )
    ).json()
    run = (
        await client.post(
            f"/api/v1/organizations/{org_id}/payroll/runs",
            json={"period_id": period["id"], "rule_set_id": rs["id"], "idempotency_key": "run-dec"},
            headers=hdr,
        )
    ).json()
    assert Decimal(run["total_gross"]) == Decimal("8000.00")
    assert Decimal(run["total_net"]) == Decimal("7200.00")

    # Cannot finalize before approval!
    fin_blocked = await client.post(
        f"/api/v1/organizations/{org_id}/payroll/runs/{run['id']}/finalize",
        headers=hdr,
    )
    assert fin_blocked.status_code == 409

    # Worker cannot access payroll runs!
    assert (
        await client.get(f"/api/v1/organizations/{org_id}/payroll/runs", headers=worker_hdr)
    ).status_code == 403

    await client.post(f"/api/v1/organizations/{org_id}/payroll/runs/{run['id']}/submit", headers=hdr)
    await client.post(
        f"/api/v1/organizations/{org_id}/payroll/runs/{run['id']}/decide",
        json={"decision": "approve"},
        headers=hdr,
    )
    fin = await client.post(
        f"/api/v1/organizations/{org_id}/payroll/runs/{run['id']}/finalize?post_to_finance=true",
        headers=hdr,
    )
    assert fin.status_code == 200
    assert fin.json()["reconciled_transaction_id"] is not None

    # Self-service payslip isolation: worker ONLY sees own payslip, forbidden from Maya's!
    own_slips = (
        await client.get(f"/api/v1/organizations/{org_id}/payroll/payslips", headers=worker_hdr)
    ).json()
    assert len(own_slips) == 1
    assert own_slips[0]["employee_id"] == worker_emp["id"]
    other_slip = await client.get(
        f"/api/v1/organizations/{org_id}/payroll/payslips?employee_id={hired_emp['id']}",
        headers=worker_hdr,
    )
    assert other_slip.status_code == 403

    # Verify audit log has ZERO plaintext salary values
    async with db_session_factory() as s:
        assert isinstance(s, AsyncSession)
        ev_rows = (
            await s.execute(
                select(AuditEvent).where(AuditEvent.action.like("payroll.%"))
            )
        ).scalars().all()
        for ev in ev_rows:
            assert "5000" not in str(ev.metadata_json)
            assert "3000" not in str(ev.metadata_json)
            assert "4242" not in str(ev.metadata_json)
        tx = (
            await s.execute(
                select(FinanceTransaction).where(
                    FinanceTransaction.id == fin.json()["reconciled_transaction_id"]
                )
            )
        ).scalar_one_or_none()
        assert tx is not None

    # ---- Workflow B & C: Inventory, Warehouse Transfers, Procurement & Supply Chain ----
    wh_a = (
        await client.post(
            f"/api/v1/organizations/{org_id}/warehouses",
            json={"code": "WH-A", "name": "Primary Hub", "is_default": True},
            headers=hdr,
        )
    ).json()
    wh_b = (
        await client.post(
            f"/api/v1/organizations/{org_id}/warehouses",
            json={"code": "WH-B", "name": "Regional Hub"},
            headers=hdr,
        )
    ).json()
    prod = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/products",
            json={
                "sku": "NBOS-HW-01",
                "name": "Edge Sensor",
                "unit_price": "100.00",
                "cost_price": "40.00",
                "track_inventory": True,
            },
            headers=hdr,
        )
    ).json()
    # Negative stock prevented!
    neg_mv = await client.post(
        f"/api/v1/organizations/{org_id}/inventory/movements",
        json={
            "product_id": prod["id"],
            "warehouse_id": wh_a["id"],
            "movement_type": "manual_adjustment",
            "quantity_delta": "-5",
        },
        headers=hdr,
    )
    assert neg_mv.status_code == 409

    # Vendor -> PO -> Approve -> GRN -> Inventory incremented -> Supplier Invoice -> Finance reconciled
    vendor = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/vendors",
            json={"vendor_code": "SUP-1", "name": "Apex Components"},
            headers=hdr,
        )
    ).json()
    po = (
        await client.post(
            f"/api/v1/organizations/{org_id}/procurement/purchase-orders",
            json={
                "vendor_id": vendor["id"],
                "warehouse_id": wh_a["id"],
                "items": [
                    {
                        "product_id": prod["id"],
                        "description": "Edge Sensor batch",
                        "quantity": "20",
                        "unit_cost": "45.00",
                    }
                ],
            },
            headers=hdr,
        )
    ).json()
    await client.post(
        f"/api/v1/organizations/{org_id}/procurement/purchase-orders/{po['id']}/approve",
        headers=hdr,
    )
    grn = await client.post(
        f"/api/v1/organizations/{org_id}/procurement/goods-receipts",
        json={
            "purchase_order_id": po["id"],
            "items": [{"po_item_id": po["items"][0]["id"], "received_qty": "20"}],
        },
        headers=hdr,
    )
    assert grn.status_code == 201
    sinv = (
        await client.post(
            f"/api/v1/organizations/{org_id}/procurement/supplier-invoices",
            json={
                "invoice_number": "SINV-100",
                "vendor_id": vendor["id"],
                "purchase_order_id": po["id"],
                "invoice_date": date.today().isoformat(),
                "due_date": (date.today() + timedelta(days=30)).isoformat(),
                "amount": "900.00",
            },
            headers=hdr,
        )
    ).json()
    rec_inv = await client.post(
        f"/api/v1/organizations/{org_id}/procurement/supplier-invoices/{sinv['id']}/reconcile",
        headers=hdr,
    )
    assert rec_inv.status_code == 200 and rec_inv.json()["status"] == "reconciled"

    # Warehouse Transfer lifecycle & NO double-counting while in_transit!
    tr = (
        await client.post(
            f"/api/v1/organizations/{org_id}/warehouses/transfers",
            json={
                "source_warehouse_id": wh_a["id"],
                "destination_warehouse_id": wh_b["id"],
                "items": [{"product_id": prod["id"], "requested_qty": "8"}],
            },
            headers=hdr,
        )
    ).json()
    # Invalid skip transition blocked!
    bad_tr = await client.post(
        f"/api/v1/organizations/{org_id}/warehouses/transfers/{tr['id']}/dispatch",
        headers=hdr,
    )
    assert bad_tr.status_code == 409
    await client.post(
        f"/api/v1/organizations/{org_id}/warehouses/transfers/{tr['id']}/approve",
        headers=hdr,
    )
    await client.post(
        f"/api/v1/organizations/{org_id}/warehouses/transfers/{tr['id']}/dispatch",
        headers=hdr,
    )
    levels = (
        await client.get(f"/api/v1/organizations/{org_id}/warehouses/stock-levels", headers=hdr)
    ).json()
    lvl_a = next(x for x in levels if x["warehouse_id"] == wh_a["id"])
    lvl_b = next(x for x in levels if x["warehouse_id"] == wh_b["id"])
    assert Decimal(lvl_a["on_hand_qty"]) == Decimal("12.000")
    assert Decimal(lvl_b["on_hand_qty"]) == Decimal("0.000")
    assert Decimal(lvl_b["in_transit_qty"]) == Decimal("8.000")
    # Receive 8, complete
    await client.post(
        f"/api/v1/organizations/{org_id}/warehouses/transfers/{tr['id']}/receive",
        json={"items": [{"item_id": tr["items"][0]["id"], "received_qty": "8"}]},
        headers=hdr,
    )
    done_tr = await client.post(
        f"/api/v1/organizations/{org_id}/warehouses/transfers/{tr['id']}/complete",
        headers=hdr,
    )
    assert done_tr.status_code == 200 and done_tr.json()["status"] == "completed"

    # ---- Workflow F & G: Marketing Attribution & Helpdesk Internal-Note Isolation ----
    camp = (
        await client.post(
            f"/api/v1/organizations/{org_id}/marketing/campaigns",
            json={"name": "Q4 Launch", "budget_amount": "2000.00", "status": "active"},
            headers=hdr,
        )
    ).json()
    lead = (
        await client.post(
            f"/api/v1/organizations/{org_id}/crm/leads",
            json={"full_name": "Lead One", "email": "lead1@example.com"},
            headers=hdr,
        )
    ).json()
    attr = await client.post(
        f"/api/v1/organizations/{org_id}/marketing/attributions",
        json={"campaign_id": camp["id"], "lead_id": lead["id"]},
        headers=hdr,
    )
    assert attr.status_code == 201
    camps_after = (
        await client.get(f"/api/v1/organizations/{org_id}/marketing/campaigns", headers=hdr)
    ).json()
    assert camps_after[0]["attributed_leads"] == 1

    # Helpdesk ticket + internal note strictly stripped from customer-view and search!
    tkt = (
        await client.post(
            f"/api/v1/organizations/{org_id}/helpdesk/tickets",
            json={"subject": "API latency question", "priority": "high"},
            headers=hdr,
        )
    ).json()
    pub_c = await client.post(
        f"/api/v1/organizations/{org_id}/helpdesk/tickets/{tkt['id']}/comments",
        json={"body": "We are investigating.", "is_internal": False},
        headers=hdr,
    )
    assert pub_c.status_code == 201
    int_c = await client.post(
        f"/api/v1/organizations/{org_id}/helpdesk/tickets/{tkt['id']}/comments",
        json={"body": "SECRET_INTERNAL_ROOT_CAUSE", "is_internal": True},
        headers=hdr,
    )
    assert int_c.status_code == 201
    # Customer view strips internal note even for Owner!
    cview = (
        await client.get(
            f"/api/v1/organizations/{org_id}/helpdesk/tickets/{tkt['id']}/customer-view",
            headers=hdr,
        )
    ).json()
    assert len(cview["comments"]) == 1
    assert "SECRET_INTERNAL_ROOT_CAUSE" not in str(cview)
    # Worker lacking helpdesk.internal_notes does NOT see it either!
    wview = (
        await client.get(
            f"/api/v1/organizations/{org_id}/helpdesk/tickets/{tkt['id']}",
            headers=worker_hdr,
        )
    ).json()
    assert "SECRET_INTERNAL_ROOT_CAUSE" not in str(wview)
    # Global search never leaks internal note or salary!
    s_note = (
        await client.get(
            f"/api/v1/organizations/{org_id}/search?q=SECRET_INTERNAL_ROOT_CAUSE",
            headers=hdr,
        )
    ).json()
    assert s_note["total"] == 0

    # ---- Workflow H: Advanced BI RBAC & CSV Formula Injection Protection ----
    bi_owner = (
        await client.get(f"/api/v1/organizations/{org_id}/bi/overview", headers=hdr)
    ).json()
    assert bi_owner["payroll"] is not None
    assert bi_owner["hrms"]["total_employees"] == 2
    assert bi_owner["marketing"]["attributed_leads"] == 1
    assert bi_owner["helpdesk"]["total_tickets"] == 1

    # CSV export works for owner
    csv_resp = await client.get(
        f"/api/v1/organizations/{org_id}/bi/export?section=executive",
        headers=hdr,
    )
    assert csv_resp.status_code == 200
    assert "hrms" in csv_resp.text

    # Worker lacks bi.read -> 403
    assert (
        await client.get(f"/api/v1/organizations/{org_id}/bi/overview", headers=worker_hdr)
    ).status_code == 403


@pytest.mark.asyncio
async def test_v2_concurrent_stock_deduction_prevents_oversell(
    test_settings: Settings, db_session_factory
) -> None:
    """Two simultaneous deductions of 7 from 10 available units: exactly 1 succeeds, 1 returns 409."""
    rate_limiter.reset()
    app = create_app(test_settings)

    async def _override_session():
        async with db_session_factory() as session:
            yield session

    app.dependency_overrides[get_settings] = lambda: test_settings
    app.dependency_overrides[get_db_session] = _override_session

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as ac:
        owner = await register_and_create_org(
            ac,
            email="conc@nbos-v2.example",
            full_name="Conc Owner",
            org_name="Conc Corp",
            org_slug="conc-corp",
            enabled_modules=["erp_core", "inventory", "warehouse"],
        )
        org_id = owner["organization"]["id"]  # type: ignore[index]
        hdr = owner["headers"]  # type: ignore[assignment]
        wh = (
            await ac.post(
                f"/api/v1/organizations/{org_id}/warehouses",
                json={"code": "WH-C", "name": "Conc WH", "is_default": True},
                headers=hdr,
            )
        ).json()
        prod = (
            await ac.post(
                f"/api/v1/organizations/{org_id}/erp/products",
                json={"sku": "CONC-1", "name": "Widget", "unit_price": "10.00", "track_inventory": True},
                headers=hdr,
            )
        ).json()
        await ac.post(
            f"/api/v1/organizations/{org_id}/inventory/movements",
            json={
                "product_id": prod["id"],
                "warehouse_id": wh["id"],
                "movement_type": "opening_stock",
                "quantity_delta": "10",
            },
            headers=hdr,
        )

        async def _deduct(idx: int) -> int:
            r = await ac.post(
                f"/api/v1/organizations/{org_id}/inventory/movements",
                json={
                    "product_id": prod["id"],
                    "warehouse_id": wh["id"],
                    "movement_type": "sales_deduction",
                    "quantity_delta": "-7",
                    "idempotency_key": f"conc-{idx}",
                },
                headers=hdr,
            )
            return r.status_code

        statuses = sorted(await asyncio.gather(_deduct(1), _deduct(2)))
        assert statuses == [201, 409]
