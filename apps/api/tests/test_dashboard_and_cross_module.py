"""Cross-module operating system workflow and role-aware dashboard summary tests."""

from __future__ import annotations

from datetime import date, timedelta

from httpx import AsyncClient
from tests.conftest import register_and_create_org


async def test_cross_module_os_flow_and_role_aware_dashboard(
    client: AsyncClient,
) -> None:
    org = await register_and_create_org(
        client,
        email="ceo@unified.io",
        full_name="Unified Owner",
        org_name="Unified Operations",
        org_slug="unified-ops",
        enabled_modules=["tasks", "erp_core", "crm", "finance", "projects"],
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    owner_headers = org["headers"]  # type: ignore[assignment]

    # Invite an employee (no finance.read permission)
    roles = (
        await client.get(
            f"/api/v1/organizations/{org_id}/roles",
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    emp_role = next(r for r in roles if r["slug"] == "employee")

    inv = (
        await client.post(
            f"/api/v1/organizations/{org_id}/invitations",
            json={"email": "rep@unified.io", "role_id": emp_role["id"]},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    rep_reg = (
        await client.post(
            "/api/v1/auth/register",
            json={
                "email": "rep@unified.io",
                "full_name": "Sales & Delivery Rep",
                "password": "StrongPassword123!",
            },
        )
    ).json()
    rep_id = rep_reg["user"]["id"]
    rep_headers = {"Authorization": f"Bearer {rep_reg['access_token']}"}
    assert (
        await client.post(
            "/api/v1/invitations/accept",
            json={"token": inv["invitation_token"]},
            headers=rep_headers,
        )
    ).status_code == 200

    # 1. Create & convert CRM Lead -> canonical ERP Customer, then create Deal
    lead_resp = await client.post(
        f"/api/v1/organizations/{org_id}/crm/leads",
        json={
            "full_name": "Elena Vance",
            "email": "elena@vancetech.io",
            "company_name": "Vance Tech",
            "source": "inbound",
        },
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert lead_resp.status_code == 201, lead_resp.text
    lead = lead_resp.json()
    conv_resp = await client.post(
        f"/api/v1/organizations/{org_id}/crm/leads/{lead['id']}/convert",
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert conv_resp.status_code == 200, conv_resp.text
    conv = conv_resp.json()
    customer_id = conv["erp_customer_id"]
    company_id = conv["company"]["id"]
    contact_id = conv["contact"]["id"]
    assert customer_id

    deal_resp = await client.post(
        f"/api/v1/organizations/{org_id}/crm/deals",
        json={
            "title": "Vance Platform License",
            "company_id": company_id,
            "contact_id": contact_id,
            "value_amount": "1000.00",
        },
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert deal_resp.status_code == 201, deal_resp.text
    deal_id = deal_resp.json()["id"]

    # 2. Schedule CRM follow-up task assigned to rep (creates record in Shared Tasks)
    followup = await client.post(
        f"/api/v1/organizations/{org_id}/crm/deals/{deal_id}/tasks",
        json={
            "title": "Send MSA contract to Elena",
            "priority": "high",
            "assignee_user_id": rep_id,
        },
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert followup.status_code == 201

    # 3. Create Finance Invoice for the same canonical ERP Customer + partial payment
    inv_resp = (
        await client.post(
            f"/api/v1/organizations/{org_id}/finance/invoices",
            json={
                "customer_id": customer_id,
                "issue_date": str(date.today()),
                "due_date": str(date.today() + timedelta(days=14)),
                "items": [
                    {
                        "description": "NBOS Platform Annual License",
                        "quantity": "1.000",
                        "unit_price": "1000.00",
                        "tax_rate_percent": "0.00",
                    }
                ],
            },
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    assert (
        await client.post(
            f"/api/v1/organizations/{org_id}/finance/invoices/{inv_resp['id']}/payments",
            json={"amount": "250.00", "payment_date": str(date.today())},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).status_code == 201

    # 4. Create Project for the same ERP Customer, add rep as contributor, complete project task
    proj = (
        await client.post(
            f"/api/v1/organizations/{org_id}/projects",
            json={
                "name": "Vance Onboarding",
                "customer_id": customer_id,
                "status": "active",
            },
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    assert (
        await client.post(
            f"/api/v1/organizations/{org_id}/projects/{proj['id']}/members",
            json={"user_id": rep_id, "project_role": "contributor"},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).status_code == 201
    proj_task = (
        await client.post(
            f"/api/v1/organizations/{org_id}/projects/{proj['id']}/tasks",
            json={"title": "Provision workspace tenants", "assignee_user_id": rep_id},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    assert (
        await client.patch(
            f"/api/v1/organizations/{org_id}/tasks/{proj_task['id']}",
            json={"status": "completed"},
            headers=rep_headers,
        )
    ).status_code == 200

    # 5. Owner sees complete cross-module dashboard backed by real records
    owner_dash = await client.get(
        f"/api/v1/organizations/{org_id}/dashboard/summary",
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert owner_dash.status_code == 200, owner_dash.text
    d = owner_dash.json()
    assert d["erp"]["customers_count"] == 1
    assert d["crm"]["converted_leads"] == 1
    assert d["crm"]["open_deals_count"] == 1
    assert d["finance"]["total_invoiced"] == "1000.00"
    assert d["finance"]["cash_received"] == "250.00"
    assert d["finance"]["outstanding_balance"] == "750.00"
    assert d["tasks"]["counts"]["total"] == 2
    assert d["tasks"]["counts"]["completed"] == 1
    assert d["projects"]["total_projects"] == 1
    assert d["projects"]["average_progress_percent"] == 100

    # Date filtering respects future window cleanly & rejects inverted ranges
    future_from = str(date.today() + timedelta(days=30))
    future_dash = (
        await client.get(
            f"/api/v1/organizations/{org_id}/dashboard/summary?date_from={future_from}",
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    assert future_dash["finance"]["total_invoiced"] == "0.00"
    bad_range = await client.get(
        f"/api/v1/organizations/{org_id}/dashboard/summary?date_from=2026-06-10&date_to=2026-06-01",
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert bad_range.status_code == 422

    # 6. Restricted employee does NOT receive finance block and sees own open task count
    emp_dash = (
        await client.get(
            f"/api/v1/organizations/{org_id}/dashboard/summary",
            headers=rep_headers,
        )
    ).json()
    assert emp_dash["finance"] is None
    assert emp_dash["tasks"]["my_open_count"] == 1
    assert emp_dash["projects"]["total_projects"] == 1

    # 7. Cross-tenant dashboard access returns 403
    org_b = await register_and_create_org(
        client,
        email="other@isolated-dash.io",
        full_name="Other Owner",
        org_name="Other Corp",
        org_slug="other-dash-corp",
    )
    cross_dash = await client.get(
        f"/api/v1/organizations/{org_id}/dashboard/summary",
        headers=org_b["headers"],  # type: ignore[arg-type]
    )
    assert cross_dash.status_code == 403
