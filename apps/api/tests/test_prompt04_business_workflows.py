"""Prompt 04 comprehensive backend tests: CRM, ERP Core, Finance, Decimal precision & security."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

from httpx import AsyncClient
from tests.conftest import register_and_create_org


async def _invite_member(
    client: AsyncClient,
    *,
    org_id: str,
    owner_headers: dict[str, str],
    email: str,
    full_name: str,
    role_slug: str,
) -> tuple[str, dict[str, str]]:
    roles = (
        await client.get(f"/api/v1/organizations/{org_id}/roles", headers=owner_headers)
    ).json()
    role = next(r for r in roles if r["slug"] == role_slug)
    inv = (
        await client.post(
            f"/api/v1/organizations/{org_id}/invitations",
            json={"email": email, "role_id": role["id"]},
            headers=owner_headers,
        )
    ).json()
    reg = (
        await client.post(
            "/api/v1/auth/register",
            json={
                "email": email,
                "full_name": full_name,
                "password": "StrongPassword123!",
            },
        )
    ).json()
    headers = {"Authorization": f"Bearer {reg['access_token']}"}
    acc = await client.post(
        "/api/v1/invitations/accept",
        json={"token": inv["invitation_token"]},
        headers=headers,
    )
    assert acc.status_code == 200
    return reg["user"]["id"], headers


async def test_crm_full_lifecycle_validation_details_conversion_and_notifications(
    client: AsyncClient,
) -> None:
    org = await register_and_create_org(
        client,
        email="crm-owner@nbos.io",
        full_name="CRM Owner",
        org_name="Atlas Commercial",
        org_slug="atlas-comm",
        enabled_modules=["tasks", "erp_core", "crm", "finance"],
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    owner_headers = org["headers"]  # type: ignore[assignment]

    rep_id, rep_headers = await _invite_member(
        client,
        org_id=org_id,
        owner_headers=owner_headers,
        email="rep@atlas.io",
        full_name="Sales Rep",
        role_slug="employee",
    )

    # Validation rejects malformed email and malformed phone
    bad_email = await client.post(
        f"/api/v1/organizations/{org_id}/crm/leads",
        json={"full_name": "Bad Email", "email": "not-an-email"},
        headers=owner_headers,
    )
    assert bad_email.status_code == 422

    bad_phone = await client.post(
        f"/api/v1/organizations/{org_id}/crm/leads",
        json={"full_name": "Bad Phone", "phone": "abc"},
        headers=owner_headers,
    )
    assert bad_phone.status_code == 422

    # Create lead assigned to Rep -> Rep receives deduplicated assignment notification
    lead_resp = await client.post(
        f"/api/v1/organizations/{org_id}/crm/leads",
        json={
            "full_name": "Rohan Kapoor",
            "email": "rohan@kapoorsteel.io",
            "phone": "+91 98200 11223",
            "company_name": "Kapoor Steel Ltd",
            "job_title": "VP Procurement",
            "source": "referral",
            "status": "contacted",
            "owner_user_id": rep_id,
            "next_follow_up_at": (datetime.now(UTC) + timedelta(days=1)).isoformat(),
        },
        headers=owner_headers,
    )
    assert lead_resp.status_code == 201
    lead_id = lead_resp.json()["id"]

    rep_notifs = (
        await client.get(
            f"/api/v1/organizations/{org_id}/notifications",
            headers=rep_headers,
        )
    ).json()
    assert any("Rohan Kapoor" in n["title"] for n in rep_notifs)

    # Update lead to qualified & log call interaction -> updates last_activity_at
    upd = await client.patch(
        f"/api/v1/organizations/{org_id}/crm/leads/{lead_id}",
        json={"status": "qualified", "notes": "Budget confirmed for Q1"},
        headers=rep_headers,
    )
    assert upd.status_code == 200
    assert upd.json()["status"] == "qualified"

    inter = await client.post(
        f"/api/v1/organizations/{org_id}/crm/leads/{lead_id}/interactions",
        json={
            "interaction_type": "call",
            "subject": "Discovery call completed",
            "body": "Requested formal quote.",
        },
        headers=rep_headers,
    )
    assert inter.status_code == 201

    # Convert lead with simultaneous opportunity creation in one transaction
    conv = await client.post(
        f"/api/v1/organizations/{org_id}/crm/leads/{lead_id}/convert",
        json={
            "create_deal": True,
            "deal_title": "Kapoor Annual Platform License",
            "deal_value": "18500.00",
        },
        headers=owner_headers,
    )
    assert conv.status_code == 200, conv.text
    c_data = conv.json()
    assert c_data["already_converted"] is False
    assert c_data["deal"]["title"] == "Kapoor Annual Platform License"
    assert c_data["deal"]["erp_customer_id"] == c_data["erp_customer_id"]
    contact_id = c_data["contact"]["id"]
    company_id = c_data["company"]["id"]
    deal_id = c_data["deal"]["id"]

    # Converted leads cannot be deleted (409 conflict)
    del_conv = await client.delete(
        f"/api/v1/organizations/{org_id}/crm/leads/{lead_id}",
        headers=owner_headers,
    )
    assert del_conv.status_code == 409

    # Contact & Company detail + update routes preserve customer relationship
    contact_detail = (
        await client.get(
            f"/api/v1/organizations/{org_id}/crm/contacts/{contact_id}",
            headers=owner_headers,
        )
    ).json()
    assert contact_detail["job_title"] == "VP Procurement"
    assert len(contact_detail["deals"]) == 1

    comp_patch = await client.patch(
        f"/api/v1/organizations/{org_id}/crm/companies/{company_id}",
        json={"industry": "Manufacturing", "email": "procurement@kapoorsteel.io"},
        headers=owner_headers,
    )
    assert comp_patch.status_code == 200
    assert comp_patch.json()["industry"] == "Manufacturing"

    comp_detail = (
        await client.get(
            f"/api/v1/organizations/{org_id}/crm/companies/{company_id}",
            headers=owner_headers,
        )
    ).json()
    assert comp_detail["erp_customer_id"] == c_data["erp_customer_id"]
    assert len(comp_detail["contacts"]) == 1
    assert len(comp_detail["deals"]) == 1

    # Employee cannot delete companies/contacts (lacks crm.delete)
    emp_del = await client.delete(
        f"/api/v1/organizations/{org_id}/crm/deals/{deal_id}",
        headers=rep_headers,
    )
    assert emp_del.status_code == 403

    # Unconverted disposable lead can be deleted cleanly by Owner
    temp_lead = (
        await client.post(
            f"/api/v1/organizations/{org_id}/crm/leads",
            json={"full_name": "Spam Test Lead"},
            headers=owner_headers,
        )
    ).json()
    assert (
        await client.delete(
            f"/api/v1/organizations/{org_id}/crm/leads/{temp_lead['id']}",
            headers=owner_headers,
        )
    ).status_code == 204

    # Analytics & Activities feed reflect conversion rate accurately
    analytics = (
        await client.get(
            f"/api/v1/organizations/{org_id}/crm/analytics",
            headers=owner_headers,
        )
    ).json()
    assert analytics["total_leads"] == 1
    assert analytics["converted_leads"] == 1
    assert analytics["conversion_rate_percent"] == "100.00"

    act_feed = (
        await client.get(
            f"/api/v1/organizations/{org_id}/crm/activities",
            headers=owner_headers,
        )
    ).json()
    assert len(act_feed["recent_interactions"]) >= 1


async def test_erp_cost_masking_customer_360_sale_transitions_and_invoice_handoff(
    client: AsyncClient,
) -> None:
    org = await register_and_create_org(
        client,
        email="erp-owner@nbos.io",
        full_name="ERP Owner",
        org_name="Vertex Industrial",
        org_slug="vertex-ind",
        enabled_modules=["tasks", "erp_core", "crm", "finance"],
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    owner_headers = org["headers"]  # type: ignore[assignment]

    _, emp_headers = await _invite_member(
        client,
        org_id=org_id,
        owner_headers=owner_headers,
        email="viewer@vertex.io",
        full_name="Catalog Viewer",
        role_slug="employee",
    )

    # Create product with cost_price -> visible to Owner, hidden (None) from Employee
    prod = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/products",
            json={
                "sku": "VTX-200",
                "name": "Servo Controller",
                "item_type": "product",
                "unit": "box",
                "unit_price": "400.00",
                "cost_price": "210.00",
                "track_inventory": True,
                "stock_quantity": "8.000",
            },
            headers=owner_headers,
        )
    ).json()
    prod_id = prod["id"]
    assert prod["cost_price"] == "210.00"
    assert prod["unit"] == "box"

    emp_prod = (
        await client.get(
            f"/api/v1/organizations/{org_id}/erp/products/{prod_id}",
            headers=emp_headers,
        )
    ).json()
    assert emp_prod["cost_price"] is None

    # Create customer & enforce duplicate email prevention
    cust = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/customers",
            json={"name": "Horizon Robotics", "email": "ap@horizon.io"},
            headers=owner_headers,
        )
    ).json()
    cust_id = cust["id"]
    dup_cust = await client.post(
        f"/api/v1/organizations/{org_id}/erp/customers",
        json={"name": "Horizon Duplicate", "email": "AP@horizon.io"},
        headers=owner_headers,
    )
    assert dup_cust.status_code == 409

    # Sale workflow: draft -> confirmed (deducts 3 units) -> cancelled (restocks 3 units)
    draft_sale = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/sales",
            json={
                "customer_id": cust_id,
                "product_id": prod_id,
                "quantity": "3.000",
                "unit_price": "400.00",
                "sale_date": str(date.today()),
                "status": "draft",
            },
            headers=owner_headers,
        )
    ).json()
    # Draft does not reduce stock yet (still 8.000)
    p_after_draft = (
        await client.get(
            f"/api/v1/organizations/{org_id}/erp/products/{prod_id}",
            headers=owner_headers,
        )
    ).json()
    assert p_after_draft["stock_quantity"] == "8.000"

    confirmed = await client.patch(
        f"/api/v1/organizations/{org_id}/erp/sales/{draft_sale['id']}",
        json={"status": "confirmed"},
        headers=owner_headers,
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "confirmed"

    p_after_confirm = (
        await client.get(
            f"/api/v1/organizations/{org_id}/erp/products/{prod_id}",
            headers=owner_headers,
        )
    ).json()
    assert p_after_confirm["stock_quantity"] == "5.000"

    # Cannot transition backwards from confirmed -> draft
    bad_rev = await client.patch(
        f"/api/v1/organizations/{org_id}/erp/sales/{draft_sale['id']}",
        json={"status": "draft"},
        headers=owner_headers,
    )
    assert bad_rev.status_code == 409

    # Create Finance invoice directly from confirmed ERP Sale
    inv_resp = await client.post(
        f"/api/v1/organizations/{org_id}/erp/sales/{draft_sale['id']}/create-invoice",
        headers=owner_headers,
    )
    assert inv_resp.status_code == 201
    assert inv_resp.json()["total_amount"] == "1200.00"
    assert inv_resp.json()["erp_sale_id"] == draft_sale["id"]

    # Double invoicing same sale is rejected
    dup_inv = await client.post(
        f"/api/v1/organizations/{org_id}/erp/sales/{draft_sale['id']}/create-invoice",
        headers=owner_headers,
    )
    assert dup_inv.status_code == 409

    # Cancelling an already-invoiced sale is rejected (409)
    cancel_invoiced = await client.patch(
        f"/api/v1/organizations/{org_id}/erp/sales/{draft_sale['id']}",
        json={"status": "cancelled"},
        headers=owner_headers,
    )
    assert cancel_invoiced.status_code == 409

    # Customer 360 exposes financial AR to Owner, but hides invoices & totals from Employee
    owner_c360 = (
        await client.get(
            f"/api/v1/organizations/{org_id}/erp/customers/{cust_id}",
            headers=owner_headers,
        )
    ).json()
    assert owner_c360["total_invoiced"] == "1200.00"
    assert owner_c360["outstanding_balance"] == "1200.00"
    assert len(owner_c360["invoices"]) == 1

    emp_c360 = (
        await client.get(
            f"/api/v1/organizations/{org_id}/erp/customers/{cust_id}",
            headers=emp_headers,
        )
    ).json()
    assert emp_c360["invoices"] == []
    assert emp_c360["outstanding_balance"] is None


async def test_finance_draft_immutability_idempotency_reports_and_cross_module_search(
    client: AsyncClient,
) -> None:
    org = await register_and_create_org(
        client,
        email="cfo@precisionfin.io",
        full_name="Finance Director",
        org_name="Precision Fin",
        org_slug="precision-fin",
        enabled_modules=["tasks", "erp_core", "crm", "finance"],
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    headers = org["headers"]  # type: ignore[assignment]

    cust = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/customers",
            json={"name": "Meridian Healthcare", "email": "billing@meridian.io"},
            headers=headers,
        )
    ).json()

    # 1. Create DRAFT invoice with multi-line tax & rounding check
    # Line 1: 2.500 x 19.99 = 49.975 -> 49.98; 5% tax = 2.499 -> 2.50 -> 52.48
    # Line 2: 1.000 x 50.00 = 50.00; 18% tax = 9.00 -> 59.00
    # Subtotal = 99.98, Tax = 11.50, Gross = 111.48, Discount = 1.48 -> Total = 110.00
    draft_resp = await client.post(
        f"/api/v1/organizations/{org_id}/finance/invoices",
        json={
            "customer_id": cust["id"],
            "issue_date": str(date.today() - timedelta(days=20)),
            "due_date": str(date.today() - timedelta(days=5)),
            "status": "draft",
            "payment_terms": "Net 15",
            "discount_amount": "1.48",
            "items": [
                {
                    "description": "Precision Calibration",
                    "quantity": "2.500",
                    "unit_price": "19.99",
                    "tax_rate_percent": "5.00",
                },
                {
                    "description": "Compliance Certification",
                    "quantity": "1.000",
                    "unit_price": "50.00",
                    "tax_rate_percent": "18.00",
                },
            ],
        },
        headers=headers,
    )
    assert draft_resp.status_code == 201, draft_resp.text
    inv = draft_resp.json()
    assert inv["status"] == "draft"
    assert inv["subtotal_amount"] == "99.98"
    assert inv["tax_amount"] == "11.50"
    assert inv["total_amount"] == "110.00"

    # Edit draft invoice cleanly
    edited = await client.patch(
        f"/api/v1/organizations/{org_id}/finance/invoices/{inv['id']}",
        json={
            "discount_amount": "0.00",
            "payment_terms": "Due on receipt",
            "items": [
                {
                    "description": "Calibration Suite",
                    "quantity": "2.000",
                    "unit_price": "100.00",
                    "tax_rate_percent": "10.00",
                }
            ],
        },
        headers=headers,
    )
    assert edited.status_code == 200
    assert edited.json()["subtotal_amount"] == "200.00"
    assert edited.json()["tax_amount"] == "20.00"
    assert edited.json()["total_amount"] == "220.00"

    # Payments rejected on draft invoice
    pay_draft = await client.post(
        f"/api/v1/organizations/{org_id}/finance/invoices/{inv['id']}/payments",
        json={"amount": "50.00", "payment_date": str(date.today())},
        headers=headers,
    )
    assert pay_draft.status_code == 409

    # Issue draft invoice -> sets sent_at; subsequent PATCH must fail (409 immutable)
    issued = await client.post(
        f"/api/v1/organizations/{org_id}/finance/invoices/{inv['id']}/issue",
        headers=headers,
    )
    assert issued.status_code == 200
    assert issued.json()["status"] == "issued"
    assert issued.json()["sent_at"] is not None

    edit_issued = await client.patch(
        f"/api/v1/organizations/{org_id}/finance/invoices/{inv['id']}",
        json={"notes": "Illegal silent edit"},
        headers=headers,
    )
    assert edit_issued.status_code == 409

    # Idempotent payment prevents duplicate payment submission
    pay_1 = await client.post(
        f"/api/v1/organizations/{org_id}/finance/invoices/{inv['id']}/payments",
        json={
            "amount": "100.00",
            "payment_date": str(date.today()),
            "method": "upi",
            "reference": "UTR-99221",
            "idempotency_key": "idem-pay-001",
        },
        headers=headers,
    )
    assert pay_1.status_code == 201
    assert pay_1.json()["balance_due"] == "120.00"

    dup_pay = await client.post(
        f"/api/v1/organizations/{org_id}/finance/invoices/{inv['id']}/payments",
        json={
            "amount": "100.00",
            "payment_date": str(date.today()),
            "method": "upi",
            "reference": "UTR-99221",
            "idempotency_key": "idem-pay-001",
        },
        headers=headers,
    )
    assert dup_pay.status_code == 409

    # Receivables report computes overdue balance & aging buckets accurately in Decimal
    report = (
        await client.get(
            f"/api/v1/organizations/{org_id}/finance/reports/receivables",
            headers=headers,
        )
    ).json()
    assert report["total_invoiced"] == "220.00"
    assert report["cash_received"] == "100.00"
    assert report["outstanding_receivables"] == "120.00"
    assert report["overdue_invoices_count"] == 1
    bucket_1_30 = next(b for b in report["aging_buckets"] if b["bucket"] == "1-30 days overdue")
    assert bucket_1_30["total_balance"] == "120.00"

    # Global Search locates payment reference & customer cleanly
    search_res = (
        await client.get(
            f"/api/v1/organizations/{org_id}/search?q=UTR-99221",
            headers=headers,
        )
    ).json()
    assert search_res["total"] >= 1
    fin_group = next(g for g in search_res["groups"] if g["group_key"] == "finance")
    assert fin_group["items"][0]["entity_type"] == "payment"

    # Payments list returns full history with customer link
    pay_list = (
        await client.get(
            f"/api/v1/organizations/{org_id}/finance/payments",
            headers=headers,
        )
    ).json()
    assert pay_list["total"] == 1
    assert pay_list["items"][0]["customer_name"] == "Meridian Healthcare"

    # Void a disposable issued invoice requires finance.approve & preserves void_reason
    inv2 = (
        await client.post(
            f"/api/v1/organizations/{org_id}/finance/invoices",
            json={
                "customer_id": cust["id"],
                "issue_date": str(date.today()),
                "due_date": str(date.today()),
                "items": [{"description": "Mistake item", "quantity": "1", "unit_price": "10.00"}],
            },
            headers=headers,
        )
    ).json()
    voided = await client.post(
        f"/api/v1/organizations/{org_id}/finance/invoices/{inv2['id']}/void",
        json={"reason": "Entered wrong billing entity"},
        headers=headers,
    )
    assert voided.status_code == 200
    assert voided.json()["status"] == "void"
    assert voided.json()["void_reason"] == "Entered wrong billing entity"
