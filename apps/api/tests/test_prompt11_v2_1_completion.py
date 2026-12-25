"""NBOS V2.1 (Prompt 11) completion, CRM-inventory automation, BI, AI & security tests."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from tests.conftest import register_and_create_org

from nbos.ai.tools import gather_authorized_business_context, select_relevant_domains
from nbos.db.models import (
    AuditEvent,
    ERPInventoryMovement,
    InventoryReservation,
)
from nbos.db.repository import TenantContext

ALL_MODULES = [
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


async def _invite_with_role_slug(
    client: AsyncClient,
    *,
    org_id: str,
    owner_hdr: dict[str, str],
    email: str,
    full_name: str,
    role_id: str,
) -> tuple[str, dict[str, str]]:
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": full_name, "password": "StrongPassword123!"},
    )
    assert reg.status_code == 201, reg.text
    uid = reg.json()["user"]["id"]
    hdr = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    inv = await client.post(
        f"/api/v1/organizations/{org_id}/invitations",
        json={"email": email, "role_id": role_id},
        headers=owner_hdr,
    )
    assert inv.status_code == 201, inv.text
    acc = await client.post(
        "/api/v1/invitations/accept",
        json={"token": inv.json()["invitation_token"]},
        headers=hdr,
    )
    assert acc.status_code == 200, acc.text
    return uid, hdr


@pytest.mark.asyncio
async def test_crm_deal_inventory_reservation_lifecycle_and_security(
    client: AsyncClient, db_session_factory
) -> None:
    """Tests explicit opt-in, rollback on insufficient stock, idempotency, release, and RBAC."""
    owner_a = await register_and_create_org(
        client,
        email="crm-inv-a@nbos-v21.example",
        full_name="Owner A",
        org_name="CRM Inv A",
        org_slug="crm-inv-a",
        enabled_modules=ALL_MODULES,
    )
    org_a = owner_a["organization"]["id"]  # type: ignore[index]
    hdr_a = owner_a["headers"]  # type: ignore[assignment]

    owner_b = await register_and_create_org(
        client,
        email="crm-inv-b@nbos-v21.example",
        full_name="Owner B",
        org_name="CRM Inv B",
        org_slug="crm-inv-b",
        enabled_modules=ALL_MODULES,
    )
    org_b = owner_b["organization"]["id"]  # type: ignore[index]
    hdr_b = owner_b["headers"]  # type: ignore[assignment]

    # Create warehouse & product with 10 units in Tenant A
    wh_a = (
        await client.post(
            f"/api/v1/organizations/{org_a}/warehouses",
            json={"code": "WH-MAIN", "name": "Main WH", "is_default": True},
            headers=hdr_a,
        )
    ).json()
    prod_a = (
        await client.post(
            f"/api/v1/organizations/{org_a}/erp/products",
            json={
                "sku": "DEAL-SKU-1",
                "name": "Telemetry Hub",
                "unit_price": "250.00",
                "cost_price": "100.00",
                "track_inventory": True,
            },
            headers=hdr_a,
        )
    ).json()
    await client.post(
        f"/api/v1/organizations/{org_a}/inventory/movements",
        json={
            "product_id": prod_a["id"],
            "warehouse_id": wh_a["id"],
            "movement_type": "opening_stock",
            "quantity_delta": "10",
        },
        headers=hdr_a,
    )

    # Tenant B product/warehouse for cross-tenant probe
    wh_b = (
        await client.post(
            f"/api/v1/organizations/{org_b}/warehouses",
            json={"code": "WH-B", "name": "Tenant B WH", "is_default": True},
            headers=hdr_b,
        )
    ).json()

    pipeline = (
        await client.get(f"/api/v1/organizations/{org_a}/crm/pipeline", headers=hdr_a)
    ).json()
    stages = pipeline["stages"]
    open_stage = next(s for s in stages if not s["is_won"] and not s["is_lost"])
    won_stage = next(s for s in stages if s["is_won"])
    lost_stage = next(s for s in stages if s["is_lost"])

    # 1. Cross-tenant warehouse rejected
    cross_deal = await client.post(
        f"/api/v1/organizations/{org_a}/crm/deals",
        json={
            "title": "Cross Tenant Probe",
            "stage_id": open_stage["id"],
            "warehouse_id": wh_b["id"],
            "product_id": prod_a["id"],
            "product_quantity": "2",
        },
        headers=hdr_a,
    )
    assert cross_deal.status_code == 422

    # 2. auto_reserve_on_win=True without product/warehouse/qty rejected (422)
    incomplete = await client.post(
        f"/api/v1/organizations/{org_a}/crm/deals",
        json={
            "title": "Incomplete Deal",
            "stage_id": open_stage["id"],
            "auto_reserve_on_win": True,
        },
        headers=hdr_a,
    )
    assert incomplete.status_code == 422

    # 3. Deal without product info moves to Won cleanly with zero reservations
    plain_deal = (
        await client.post(
            f"/api/v1/organizations/{org_a}/crm/deals",
            json={"title": "Consulting Deal", "stage_id": open_stage["id"]},
            headers=hdr_a,
        )
    ).json()
    plain_won = await client.patch(
        f"/api/v1/organizations/{org_a}/crm/deals/{plain_deal['id']}",
        json={"stage_id": won_stage["id"]},
        headers=hdr_a,
    )
    assert plain_won.status_code == 200
    assert plain_won.json()["status"] == "won"
    res_list_0 = (
        await client.get(f"/api/v1/organizations/{org_a}/inventory/reservations", headers=hdr_a)
    ).json()
    assert len(res_list_0) == 0

    # 4. Insufficient stock (qty=15 vs 10) rolls back deal stage AND inventory!
    big_deal = (
        await client.post(
            f"/api/v1/organizations/{org_a}/crm/deals",
            json={
                "title": "Oversized Order",
                "stage_id": open_stage["id"],
                "product_id": prod_a["id"],
                "warehouse_id": wh_a["id"],
                "product_quantity": "15",
                "auto_reserve_on_win": True,
            },
            headers=hdr_a,
        )
    ).json()
    fail_win = await client.patch(
        f"/api/v1/organizations/{org_a}/crm/deals/{big_deal['id']}",
        json={"stage_id": won_stage["id"]},
        headers=hdr_a,
    )
    assert fail_win.status_code == 409
    reloaded_big = (
        await client.get(f"/api/v1/organizations/{org_a}/crm/deals/{big_deal['id']}", headers=hdr_a)
    ).json()
    assert reloaded_big["status"] == "open"
    assert reloaded_big["linked_reservation"] is None

    # 5. Unauthorized user (crm.write ONLY, NO inventory.write) blocked (403)
    crm_only_role = (
        await client.post(
            f"/api/v1/organizations/{org_a}/roles",
            json={
                "name": "CRM Rep No Inventory",
                "slug": "crm-rep-no-inv",
                "description": "CRM write without inventory write",
                "permissions": ["org.read", "modules.read", "crm.read", "crm.write"],
            },
            headers=hdr_a,
        )
    ).json()
    _, rep_hdr = await _invite_with_role_slug(
        client,
        org_id=org_a,
        owner_hdr=hdr_a,
        email="crm-rep@nbos-v21.example",
        full_name="CRM Rep",
        role_id=crm_only_role["id"],
    )
    good_deal = (
        await client.post(
            f"/api/v1/organizations/{org_a}/crm/deals",
            json={
                "title": "Valid Hardware Order",
                "stage_id": open_stage["id"],
                "product_id": prod_a["id"],
                "warehouse_id": wh_a["id"],
                "product_quantity": "4",
                "auto_reserve_on_win": True,
            },
            headers=hdr_a,
        )
    ).json()
    rep_blocked = await client.patch(
        f"/api/v1/organizations/{org_a}/crm/deals/{good_deal['id']}",
        json={"stage_id": won_stage["id"]},
        headers=rep_hdr,
    )
    assert rep_blocked.status_code == 403
    rep_manual = await client.post(
        f"/api/v1/organizations/{org_a}/crm/deals/{good_deal['id']}/reserve-stock",
        headers=rep_hdr,
    )
    assert rep_manual.status_code == 403

    # 5b. Unauthorized user (crm.read + inventory.write, NO crm.write) blocked (403)
    inv_only_role = (
        await client.post(
            f"/api/v1/organizations/{org_a}/roles",
            json={
                "name": "Inv Writer Read CRM",
                "slug": "inv-writer-read-crm",
                "description": "Inventory write without crm.write",
                "permissions": [
                    "org.read",
                    "modules.read",
                    "crm.read",
                    "inventory.read",
                    "inventory.write",
                ],
            },
            headers=hdr_a,
        )
    ).json()
    _, inv_hdr = await _invite_with_role_slug(
        client,
        org_id=org_a,
        owner_hdr=hdr_a,
        email="inv-only@nbos-v21.example",
        full_name="Inventory Only",
        role_id=inv_only_role["id"],
    )
    assert (
        await client.post(
            f"/api/v1/organizations/{org_a}/crm/deals/{good_deal['id']}/reserve-stock",
            headers=inv_hdr,
        )
    ).status_code == 403

    # 5c. Service product (track_inventory=False) rejected for auto_reserve_on_win (422)
    svc_prod = (
        await client.post(
            f"/api/v1/organizations/{org_a}/erp/products",
            json={
                "sku": "SVC-ONLY-1",
                "name": "Onboarding Service",
                "item_type": "service",
                "unit_price": "500.00",
                "track_inventory": False,
            },
            headers=hdr_a,
        )
    ).json()
    assert (
        await client.post(
            f"/api/v1/organizations/{org_a}/crm/deals",
            json={
                "title": "Service Auto Reserve Fail",
                "stage_id": open_stage["id"],
                "product_id": svc_prod["id"],
                "warehouse_id": wh_a["id"],
                "product_quantity": "1",
                "auto_reserve_on_win": True,
            },
            headers=hdr_a,
        )
    ).status_code == 422

    # 6. Authorized Win auto-reserves 4 units, idempotent re-reserve never duplicates
    won_ok = await client.patch(
        f"/api/v1/organizations/{org_a}/crm/deals/{good_deal['id']}",
        json={"stage_id": won_stage["id"]},
        headers=hdr_a,
    )
    assert won_ok.status_code == 200
    # Changing linked product_quantity while reservation is active must be rejected (409)
    drift_attempt = await client.patch(
        f"/api/v1/organizations/{org_a}/crm/deals/{good_deal['id']}",
        json={"product_quantity": "2"},
        headers=hdr_a,
    )
    assert drift_attempt.status_code == 409
    detail = (
        await client.get(
            f"/api/v1/organizations/{org_a}/crm/deals/{good_deal['id']}", headers=hdr_a
        )
    ).json()
    assert detail["linked_reservation"]["status"] == "active"
    assert Decimal(detail["linked_reservation"]["quantity"]) == Decimal("4.000")

    # Repeated manual reserve call is idempotent
    idem = await client.post(
        f"/api/v1/organizations/{org_a}/crm/deals/{good_deal['id']}/reserve-stock",
        headers=hdr_a,
    )
    assert idem.status_code == 201
    levels = (
        await client.get(f"/api/v1/organizations/{org_a}/warehouses/stock-levels", headers=hdr_a)
    ).json()
    lvl = next(x for x in levels if x["warehouse_id"] == wh_a["id"])
    assert Decimal(lvl["reserved_qty"]) == Decimal("4.000")
    assert Decimal(lvl["available_qty"]) == Decimal("6.000")

    # Verify audit + movement source_module == "crm"
    async with db_session_factory() as s:
        assert isinstance(s, AsyncSession)
        res_rows = (
            await s.execute(
                select(InventoryReservation).where(
                    InventoryReservation.reference_type == "crm_deal",
                    InventoryReservation.reference_id == good_deal["id"],
                )
            )
        ).scalars().all()
        assert len(res_rows) == 1
        mv = (
            await s.execute(
                select(ERPInventoryMovement).where(
                    ERPInventoryMovement.reference_type == "crm_deal",
                    ERPInventoryMovement.reference_id == good_deal["id"],
                )
            )
        ).scalar_one()
        assert mv.source_module == "crm"

    # 7. Moving deal to Lost auto-releases reserved stock
    lost_ok = await client.patch(
        f"/api/v1/organizations/{org_a}/crm/deals/{good_deal['id']}",
        json={"stage_id": lost_stage["id"], "lost_reason": "Cancelled"},
        headers=hdr_a,
    )
    assert lost_ok.status_code == 200
    levels_after = (
        await client.get(f"/api/v1/organizations/{org_a}/warehouses/stock-levels", headers=hdr_a)
    ).json()
    lvl_after = next(x for x in levels_after if x["warehouse_id"] == wh_a["id"])
    assert Decimal(lvl_after["reserved_qty"]) == Decimal("0.000")
    assert Decimal(lvl_after["available_qty"]) == Decimal("10.000")


@pytest.mark.asyncio
async def test_v2_1_payroll_procurement_helpdesk_bi_and_ai_guards(
    client: AsyncClient, db_session_factory
) -> None:
    """Covers component edit, RFQ award, doc/attachment isolation, BI parity & AI guards."""
    org_a_reg = await register_and_create_org(
        client,
        email="v21-a@nbos-v21.example",
        full_name="V21 Owner A",
        org_name="V21 Tenant A",
        org_slug="v21-tenant-a",
        enabled_modules=ALL_MODULES,
    )
    org_a = org_a_reg["organization"]["id"]  # type: ignore[index]
    hdr_a = org_a_reg["headers"]  # type: ignore[assignment]

    org_b_reg = await register_and_create_org(
        client,
        email="v21-b@nbos-v21.example",
        full_name="V21 Owner B",
        org_name="V21 Tenant B",
        org_slug="v21-tenant-b",
        enabled_modules=ALL_MODULES,
    )
    org_b = org_b_reg["organization"]["id"]  # type: ignore[index]
    hdr_b = org_b_reg["headers"]  # type: ignore[assignment]

    # Instantiate Business Analyst role (bi.read + bi.export, NO payroll.read)
    ba_role = (
        await client.post(
            f"/api/v1/organizations/{org_a}/roles/from-template",
            json={"template_slug": "business-analyst"},
            headers=hdr_a,
        )
    ).json()
    _, ba_hdr = await _invite_with_role_slug(
        client,
        org_id=org_a,
        owner_hdr=hdr_a,
        email="ba@nbos-v21.example",
        full_name="BI Analyst",
        role_id=ba_role["id"],
    )

    roles_a = (await client.get(f"/api/v1/organizations/{org_a}/roles", headers=hdr_a)).json()
    emp_role = next(r for r in roles_a if r["slug"] == "employee")
    _, emp_hdr = await _invite_with_role_slug(
        client,
        org_id=org_a,
        owner_hdr=hdr_a,
        email="emp@nbos-v21.example",
        full_name="Basic Employee",
        role_id=emp_role["id"],
    )

    # ---- Payroll Component Edit + Adjustment + Run Breakdown ----
    dept_a = (
        await client.post(
            f"/api/v1/organizations/{org_a}/erp/departments",
            json={"code": "ENG", "name": "Engineering"},
            headers=hdr_a,
        )
    ).json()
    dept_b = (
        await client.post(
            f"/api/v1/organizations/{org_b}/erp/departments",
            json={"code": "SEC", "name": "Tenant B Secret Dept"},
            headers=hdr_b,
        )
    ).json()
    emp = (
        await client.post(
            f"/api/v1/organizations/{org_a}/hrms/employees",
            json={
                "first_name": "Neha",
                "last_name": "Verma",
                "work_email": "neha@nbos-v21.example",
                "department_id": dept_a["id"],
                "joining_date": date.today().isoformat(),
            },
            headers=hdr_a,
        )
    ).json()
    comp = (
        await client.post(
            f"/api/v1/organizations/{org_a}/payroll/components",
            json={
                "code": "HRA",
                "name": "Housing Allowance",
                "kind": "earning",
                "calc_method": "fixed",
                "default_amount": "200.00",
            },
            headers=hdr_a,
        )
    ).json()
    # Unauthorized employee blocked from component PATCH
    assert (
        await client.patch(
            f"/api/v1/organizations/{org_a}/payroll/components/{comp['id']}",
            json={"default_amount": "999.00"},
            headers=emp_hdr,
        )
    ).status_code == 403
    comp_upd = await client.patch(
        f"/api/v1/organizations/{org_a}/payroll/components/{comp['id']}",
        json={"name": "Housing Stipend", "default_amount": "350.00"},
        headers=hdr_a,
    )
    assert comp_upd.status_code == 200
    assert Decimal(comp_upd.json()["default_amount"]) == Decimal("350.00")

    struct = (
        await client.post(
            f"/api/v1/organizations/{org_a}/payroll/structures",
            json={
                "code": "ST-V21",
                "name": "Standard V21",
                "items": [{"component_id": comp["id"]}],
            },
            headers=hdr_a,
        )
    ).json()
    await client.post(
        f"/api/v1/organizations/{org_a}/payroll/compensations",
        json={
            "employee_id": emp["id"],
            "salary_structure_id": struct["id"],
            "base_salary": "4000.00",
            "effective_from": "2026-01-01",
        },
        headers=hdr_a,
    )
    period = (
        await client.post(
            f"/api/v1/organizations/{org_a}/payroll/periods",
            json={
                "code": "2026-12",
                "name": "Dec 2026",
                "start_date": "2026-12-01",
                "end_date": "2026-12-31",
                "pay_date": "2026-12-31",
            },
            headers=hdr_a,
        )
    ).json()
    await client.post(
        f"/api/v1/organizations/{org_a}/payroll/adjustments",
        json={
            "period_id": period["id"],
            "employee_id": emp["id"],
            "kind": "bonus",
            "amount": "150.00",
            "reason": "Spot award",
        },
        headers=hdr_a,
    )
    run = (
        await client.post(
            f"/api/v1/organizations/{org_a}/payroll/runs",
            json={"period_id": period["id"], "idempotency_key": "v21-run"},
            headers=hdr_a,
        )
    ).json()
    # Base 4000 + edited component 350 + bonus 150 = 4500.00
    assert Decimal(run["total_gross"]) == Decimal("4500.00")
    run_detail = (
        await client.get(f"/api/v1/organizations/{org_a}/payroll/runs/{run['id']}", headers=hdr_a)
    ).json()
    assert len(run_detail["items"]) == 1
    assert Decimal(run_detail["items"][0]["total_adjustments"]) == Decimal("150.00")

    # ---- Procurement RFQ, Cross-tenant PR guard, Quotation Select, Supplier Docs ----
    pr_b = (
        await client.post(
            f"/api/v1/organizations/{org_b}/procurement/purchase-requests",
            json={
                "title": "Tenant B Secret PR",
                "items": [
                    {"description": "Item X", "quantity": "1", "estimated_unit_cost": "10.00"}
                ],
            },
            headers=hdr_b,
        )
    ).json()
    cross_rfq = await client.post(
        f"/api/v1/organizations/{org_a}/procurement/rfqs",
        json={
            "title": "Cross PR Test",
            "purchase_request_id": pr_b["id"],
            "items": [{"description": "Sensor", "quantity": "5"}],
        },
        headers=hdr_a,
    )
    assert cross_rfq.status_code == 422

    v1 = (
        await client.post(
            f"/api/v1/organizations/{org_a}/erp/vendors",
            json={"vendor_code": "V-ALPHA", "name": "Alpha Supply"},
            headers=hdr_a,
        )
    ).json()
    v2 = (
        await client.post(
            f"/api/v1/organizations/{org_a}/erp/vendors",
            json={"vendor_code": "V-BETA", "name": "Beta Supply"},
            headers=hdr_a,
        )
    ).json()
    rfq = (
        await client.post(
            f"/api/v1/organizations/{org_a}/procurement/rfqs",
            json={
                "title": "Edge Gateways Q1",
                "items": [{"description": "Gateway", "quantity": "10"}],
            },
            headers=hdr_a,
        )
    ).json()
    q1 = (
        await client.post(
            f"/api/v1/organizations/{org_a}/procurement/quotations",
            json={
                "rfq_id": rfq["id"],
                "vendor_id": v1["id"],
                "items": [{"description": "Gateway", "quantity": "10", "unit_cost": "80.00"}],
            },
            headers=hdr_a,
        )
    ).json()
    q2 = (
        await client.post(
            f"/api/v1/organizations/{org_a}/procurement/quotations",
            json={
                "rfq_id": rfq["id"],
                "vendor_id": v2["id"],
                "items": [{"description": "Gateway", "quantity": "10", "unit_cost": "65.00"}],
            },
            headers=hdr_a,
        )
    ).json()
    # Employee blocked from awarding quotation
    assert (
        await client.post(
            f"/api/v1/organizations/{org_a}/procurement/quotations/{q2['id']}/select",
            headers=emp_hdr,
        )
    ).status_code == 403
    sel = await client.post(
        f"/api/v1/organizations/{org_a}/procurement/quotations/{q2['id']}/select",
        headers=hdr_a,
    )
    assert sel.status_code == 200 and sel.json()["status"] == "selected"
    all_q = (
        await client.get(f"/api/v1/organizations/{org_a}/procurement/quotations", headers=hdr_a)
    ).json()
    q1_after = next(x for x in all_q if x["id"] == q1["id"])
    assert q1_after["status"] == "rejected"
    rfqs_after = (
        await client.get(f"/api/v1/organizations/{org_a}/procurement/rfqs", headers=hdr_a)
    ).json()
    assert rfqs_after[0]["status"] == "awarded"
    # Awarded RFQ rejects new quotations and re-selecting rejected quote (409)
    assert (
        await client.post(
            f"/api/v1/organizations/{org_a}/procurement/quotations",
            json={
                "rfq_id": rfq["id"],
                "vendor_id": v1["id"],
                "items": [{"description": "Gateway", "quantity": "10", "unit_cost": "50.00"}],
            },
            headers=hdr_a,
        )
    ).status_code == 409
    assert (
        await client.post(
            f"/api/v1/organizations/{org_a}/procurement/quotations/{q1['id']}/select",
            headers=hdr_a,
        )
    ).status_code == 409

    # Purchase return guards: draft PO rejected (409)
    draft_po = (
        await client.post(
            f"/api/v1/organizations/{org_a}/procurement/purchase-orders",
            json={
                "vendor_id": v1["id"],
                "items": [{"description": "Gateway", "quantity": "5", "unit_cost": "60.00"}],
            },
            headers=hdr_a,
        )
    ).json()
    assert (
        await client.post(
            f"/api/v1/organizations/{org_a}/procurement/returns",
            json={
                "purchase_order_id": draft_po["id"],
                "reason": "Too early",
                "items": [{"product_id": str(uuid.uuid4()), "quantity": "1"}],
            },
            headers=hdr_a,
        )
    ).status_code == 409

    # Cross-tenant PO probe on supply-chain exception rejected (422)
    po_b = (
        await client.post(
            f"/api/v1/organizations/{org_b}/procurement/purchase-orders",
            json={
                "vendor_id": (
                    await client.post(
                        f"/api/v1/organizations/{org_b}/erp/vendors",
                        json={"vendor_code": "V-B1", "name": "Tenant B Vendor"},
                        headers=hdr_b,
                    )
                ).json()["id"],
                "items": [{"description": "Secret Part", "quantity": "1", "unit_cost": "10.00"}],
            },
            headers=hdr_b,
        )
    ).json()
    assert (
        await client.post(
            f"/api/v1/organizations/{org_a}/supply-chain/exceptions",
            json={
                "exception_type": "delay",
                "severity": "high",
                "title": "Cross Tenant PO",
                "purchase_order_id": po_b["id"],
            },
            headers=hdr_a,
        )
    ).status_code == 422

    # Supplier document upload + cross-tenant download blocked
    sup_doc = await client.post(
        f"/api/v1/organizations/{org_a}/procurement/suppliers/{v1['id']}/documents",
        files={"file": ("iso.txt", b"ISO-9001 cert", "text/plain")},
        data={"title": "ISO Cert", "category": "certificate"},
        headers=hdr_a,
    )
    assert sup_doc.status_code == 201
    assert (
        await client.get(
            f"/api/v1/organizations/{org_a}/procurement/supplier-documents/{sup_doc.json()['id']}/download",
            headers=hdr_b,
        )
    ).status_code == 403

    # ---- Helpdesk SLA + Escalation + Internal Attachment Isolation ----
    await client.post(
        f"/api/v1/organizations/{org_a}/helpdesk/sla-policies",
        json={
            "name": "Urgent SLA",
            "priority": "urgent",
            "first_response_minutes": 30,
            "resolution_minutes": 240,
        },
        headers=hdr_a,
    )
    tkt = (
        await client.post(
            f"/api/v1/organizations/{org_a}/helpdesk/tickets",
            json={"subject": "Production outage inquiry", "priority": "urgent"},
            headers=hdr_a,
        )
    ).json()
    assert tkt["first_response_due_at"] is not None
    assert tkt["resolution_due_at"] is not None
    pub_att = await client.post(
        f"/api/v1/organizations/{org_a}/helpdesk/tickets/{tkt['id']}/attachments",
        files={"file": ("public.txt", b"customer visible", "text/plain")},
        data={"is_internal": "false"},
        headers=hdr_a,
    )
    int_att = await client.post(
        f"/api/v1/organizations/{org_a}/helpdesk/tickets/{tkt['id']}/attachments",
        files={"file": ("internal_trace.txt", b"INTERNAL_STACK_TRACE", "text/plain")},
        data={"is_internal": "true"},
        headers=hdr_a,
    )
    assert pub_att.status_code == 201 and int_att.status_code == 201
    cv = (
        await client.get(
            f"/api/v1/organizations/{org_a}/helpdesk/tickets/{tkt['id']}/customer-view",
            headers=hdr_a,
        )
    ).json()
    assert len(cv["attachments"]) == 1
    assert "internal_trace.txt" not in str(cv)
    assert (
        await client.get(
            f"/api/v1/organizations/{org_a}/helpdesk/attachments/{int_att.json()['id']}/download",
            headers=emp_hdr,
        )
    ).status_code == 403

    # ---- HRMS Attendance Correction Request & Approval ----
    ci = datetime.now(UTC) - timedelta(hours=8)
    co = datetime.now(UTC)
    corr = await client.post(
        f"/api/v1/organizations/{org_a}/hrms/attendance/corrections",
        json={
            "employee_id": emp["id"],
            "attendance_date": date.today().isoformat(),
            "requested_check_in_at": ci.isoformat(),
            "requested_check_out_at": co.isoformat(),
            "requested_break_minutes": 30,
            "reason": "Forgot web check-in",
        },
        headers=hdr_a,
    )
    assert corr.status_code == 201
    corr_ok = await client.post(
        f"/api/v1/organizations/{org_a}/hrms/attendance/corrections/{corr.json()['id']}/review",
        json={"decision": "approve", "review_notes": "Confirmed"},
        headers=hdr_a,
    )
    assert corr_ok.status_code == 200 and corr_ok.json()["status"] == "approved"

    # ---- BI Cross-Tenant Dept Check, CSV Parity & Payroll Exclusion ----
    cross_bi = await client.get(
        f"/api/v1/organizations/{org_a}/bi/overview?department_id={dept_b['id']}",
        headers=hdr_a,
    )
    assert cross_bi.status_code == 404
    cross_csv = await client.get(
        f"/api/v1/organizations/{org_a}/bi/export?section=executive&department_id={dept_b['id']}",
        headers=hdr_a,
    )
    assert cross_csv.status_code == 404

    ba_bi = (
        await client.get(
            f"/api/v1/organizations/{org_a}/bi/overview?department_id={dept_a['id']}",
            headers=ba_hdr,
        )
    ).json()
    assert ba_bi["payroll"] is None
    assert "payroll" in ba_bi["restricted_or_disabled_sections"]
    assert ba_bi["hrms"]["filtered_department_employees"] == 1
    assert (
        await client.get(
            f"/api/v1/organizations/{org_a}/bi/export?section=payroll",
            headers=ba_hdr,
        )
    ).status_code == 403
    ba_csv = await client.get(
        f"/api/v1/organizations/{org_a}/bi/export?section=executive&department_id={dept_a['id']}",
        headers=ba_hdr,
    )
    assert ba_csv.status_code == 200
    assert "payroll," not in ba_csv.text.lower()
    assert "filtered_department_employees,1" in ba_csv.text
    assert "warehouse,warehouse_count" in ba_csv.text
    assert "procurement,supplier_count" in ba_csv.text

    # Deactivating a payroll component excludes it from subsequent draft runs
    deact = await client.patch(
        f"/api/v1/organizations/{org_a}/payroll/components/{comp['id']}",
        json={"is_active": False},
        headers=hdr_a,
    )
    assert deact.status_code == 200 and deact.json()["is_active"] is False
    period2 = (
        await client.post(
            f"/api/v1/organizations/{org_a}/payroll/periods",
            json={
                "code": "2027-01",
                "name": "Jan 2027",
                "start_date": "2027-01-01",
                "end_date": "2027-01-31",
                "pay_date": "2027-01-31",
            },
            headers=hdr_a,
        )
    ).json()
    run2 = (
        await client.post(
            f"/api/v1/organizations/{org_a}/payroll/runs",
            json={"period_id": period2["id"], "idempotency_key": "v21-run-2"},
            headers=hdr_a,
        )
    ).json()
    # Base 4000 only (deactivated 350 component excluded)
    assert Decimal(run2["total_gross"]) == Decimal("4000.00")

    # ---- AI Context Guard: Payroll Never Enters AI Context ----
    assert "payroll" not in select_relevant_domains("show me employee payroll and salaries")
    async with db_session_factory() as s:
        assert isinstance(s, AsyncSession)
        owner_tenant = TenantContext(
            organization_id=uuid.UUID(org_a),
            organization_slug="v21-tenant-a",
            organization_name="V21 Tenant A",
            user_id=uuid.UUID(org_a_reg["user"]["id"]),  # type: ignore[index]
            membership_id=uuid.uuid4(),
            role_id=uuid.uuid4(),
            role_slug="owner",
            permissions=frozenset({"org.read", "bi.read", "payroll.read", "hr.employees.read"}),
            enabled_modules=frozenset(ALL_MODULES),
        )
        bundle = await gather_authorized_business_context(
            s, tenant=owner_tenant, question="executive bi analytics report and payroll"
        )
        joined = "\n".join(bundle.context_sections)
        assert "4500" not in joined
        assert "payroll" not in joined.lower() or "payroll excluded" in joined.lower()

        # Verify audit events were recorded cleanly
        aud_cnt = (
            await s.execute(
                select(AuditEvent).where(
                    AuditEvent.organization_id == uuid.UUID(org_a),
                    AuditEvent.action.in_(
                        ["payroll.component.update", "procurement.quotation.select"]
                    ),
                )
            )
        ).scalars().all()
        assert len(aud_cnt) >= 2


@pytest.mark.asyncio
async def test_v2_1_bi_department_breakdown_concurrency_and_returns_cap(
    client: AsyncClient, db_session_factory
) -> None:
    """Validates BI dept-scoped attendance/leave, GRN->return cap, and concurrent reserve safety."""
    import asyncio

    owner = await register_and_create_org(
        client,
        email="v21-conc@nbos-v21.example",
        full_name="Conc Owner",
        org_name="V21 Conc Org",
        org_slug="v21-conc-org",
        enabled_modules=ALL_MODULES,
    )
    org_id = owner["organization"]["id"]  # type: ignore[index]
    hdr = owner["headers"]  # type: ignore[assignment]

    # Two departments with one employee each; only Dept 1 gets attendance record
    d1 = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/departments",
            json={"code": "D1", "name": "Ops"},
            headers=hdr,
        )
    ).json()
    d2 = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/departments",
            json={"code": "D2", "name": "Sales"},
            headers=hdr,
        )
    ).json()
    e1 = (
        await client.post(
            f"/api/v1/organizations/{org_id}/hrms/employees",
            json={
                "first_name": "One",
                "last_name": "Ops",
                "work_email": "one@v21-conc.example",
                "department_id": d1["id"],
                "joining_date": date.today().isoformat(),
            },
            headers=hdr,
        )
    ).json()
    await client.post(
        f"/api/v1/organizations/{org_id}/hrms/employees",
        json={
            "first_name": "Two",
            "last_name": "Sales",
            "work_email": "two@v21-conc.example",
            "department_id": d2["id"],
            "joining_date": date.today().isoformat(),
        },
        headers=hdr,
    )
    await client.post(
        f"/api/v1/organizations/{org_id}/hrms/attendance/check-in",
        json={"employee_id": e1["id"]},
        headers=hdr,
    )
    bi_d1 = (
        await client.get(
            f"/api/v1/organizations/{org_id}/bi/overview?department_id={d1['id']}",
            headers=hdr,
        )
    ).json()
    bi_d2 = (
        await client.get(
            f"/api/v1/organizations/{org_id}/bi/overview?department_id={d2['id']}",
            headers=hdr,
        )
    ).json()
    assert sum(bi_d1["hrms"]["attendance_breakdown"].values()) == 1
    assert sum(bi_d2["hrms"]["attendance_breakdown"].values()) == 0

    # PO -> Approve -> GRN(5) -> Return(3 OK) -> Return(3 fails 409)
    wh = (
        await client.post(
            f"/api/v1/organizations/{org_id}/warehouses",
            json={"code": "WH-RET", "name": "Return WH", "is_default": True},
            headers=hdr,
        )
    ).json()
    vnd = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/vendors",
            json={"vendor_code": "V-RET", "name": "Return Vendor"},
            headers=hdr,
        )
    ).json()
    prod = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/products",
            json={
                "sku": "RET-SKU",
                "name": "Returnable Widget",
                "unit_price": "50.00",
                "cost_price": "20.00",
                "track_inventory": True,
            },
            headers=hdr,
        )
    ).json()
    po = (
        await client.post(
            f"/api/v1/organizations/{org_id}/procurement/purchase-orders",
            json={
                "vendor_id": vnd["id"],
                "warehouse_id": wh["id"],
                "items": [
                    {
                        "product_id": prod["id"],
                        "description": "Returnable Widget",
                        "quantity": "5",
                        "unit_cost": "20.00",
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
            "items": [{"po_item_id": po["items"][0]["id"], "received_qty": "5"}],
        },
        headers=hdr,
    )
    assert grn.status_code == 201
    r1 = await client.post(
        f"/api/v1/organizations/{org_id}/procurement/returns",
        json={
            "purchase_order_id": po["id"],
            "reason": "Damaged seal",
            "items": [{"product_id": prod["id"], "quantity": "3"}],
        },
        headers=hdr,
    )
    assert r1.status_code == 201
    r2 = await client.post(
        f"/api/v1/organizations/{org_id}/procurement/returns",
        json={
            "purchase_order_id": po["id"],
            "reason": "Over-return attempt",
            "items": [{"product_id": prod["id"], "quantity": "3"}],
        },
        headers=hdr,
    )
    assert r2.status_code == 409

    # Simultaneous CRM deal auto-reserve race for remaining 2 units (only 1 wins!)
    pipeline = (
        await client.get(f"/api/v1/organizations/{org_id}/crm/pipeline", headers=hdr)
    ).json()
    open_stage = next(s for s in pipeline["stages"] if not s["is_won"] and not s["is_lost"])
    won_stage = next(s for s in pipeline["stages"] if s["is_won"])
    d_race1 = (
        await client.post(
            f"/api/v1/organizations/{org_id}/crm/deals",
            json={
                "title": "Race Deal 1",
                "stage_id": open_stage["id"],
                "product_id": prod["id"],
                "warehouse_id": wh["id"],
                "product_quantity": "2",
                "auto_reserve_on_win": True,
            },
            headers=hdr,
        )
    ).json()
    d_race2 = (
        await client.post(
            f"/api/v1/organizations/{org_id}/crm/deals",
            json={
                "title": "Race Deal 2",
                "stage_id": open_stage["id"],
                "product_id": prod["id"],
                "warehouse_id": wh["id"],
                "product_quantity": "2",
                "auto_reserve_on_win": True,
            },
            headers=hdr,
        )
    ).json()
    res_a, res_b = await asyncio.gather(
        client.patch(
            f"/api/v1/organizations/{org_id}/crm/deals/{d_race1['id']}",
            json={"stage_id": won_stage["id"]},
            headers=hdr,
        ),
        client.patch(
            f"/api/v1/organizations/{org_id}/crm/deals/{d_race2['id']}",
            json={"stage_id": won_stage["id"]},
            headers=hdr,
        ),
    )
    assert sorted([res_a.status_code, res_b.status_code]) == [200, 409]
    async with db_session_factory() as s:
        assert isinstance(s, AsyncSession)
        active_rows = (
            await s.execute(
                select(InventoryReservation).where(
                    InventoryReservation.organization_id == uuid.UUID(org_id),
                    InventoryReservation.reference_type == "crm_deal",
                    InventoryReservation.status == "active",
                )
            )
        ).scalars().all()
        assert len(active_rows) == 1

    # Helpdesk internal note never enters AI context
    tkt = (
        await client.post(
            f"/api/v1/organizations/{org_id}/helpdesk/tickets",
            json={"subject": "Latency spike", "priority": "high"},
            headers=hdr,
        )
    ).json()
    await client.post(
        f"/api/v1/organizations/{org_id}/helpdesk/tickets/{tkt['id']}/comments",
        json={"body": "INTERNAL_SECRET_999", "is_internal": True},
        headers=hdr,
    )
    async with db_session_factory() as s:
        assert isinstance(s, AsyncSession)
        ctx = TenantContext(
            organization_id=uuid.UUID(org_id),
            organization_slug="v21-conc-org",
            organization_name="V21 Conc Org",
            user_id=uuid.UUID(owner["user"]["id"]),  # type: ignore[index]
            membership_id=uuid.uuid4(),
            role_id=uuid.uuid4(),
            role_slug="owner",
            permissions=frozenset({"org.read", "helpdesk.read", "helpdesk.internal_notes"}),
            enabled_modules=frozenset(ALL_MODULES),
        )
        ai_bundle = await gather_authorized_business_context(
            s, tenant=ctx, question="helpdesk support tickets summary"
        )
        assert "INTERNAL_SECRET_999" not in "\n".join(ai_bundle.context_sections)
