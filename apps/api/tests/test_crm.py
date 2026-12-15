"""CRM tests: lead lifecycle, idempotent ERP conversion, deals, tasks link, isolation."""

from __future__ import annotations

from httpx import AsyncClient
from tests.conftest import register_and_create_org


async def test_crm_lead_conversion_deals_pipeline_and_shared_tasks(
    client: AsyncClient,
) -> None:
    org = await register_and_create_org(
        client,
        email="sales@crmorg.io",
        full_name="Sales Lead",
        org_name="CRM Org",
        org_slug="crm-org",
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    headers = org["headers"]  # type: ignore[assignment]

    # Create lead
    lead_resp = await client.post(
        f"/api/v1/organizations/{org_id}/crm/leads",
        json={
            "full_name": "Priya Verma",
            "email": "priya@vermalabs.io",
            "company_name": "Verma Labs",
            "source": "referral",
            "status": "qualified",
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert lead_resp.status_code == 201
    lead_id = lead_resp.json()["id"]

    # Schedule follow-up task on the lead -> creates shared Task in Task Management
    task_resp = await client.post(
        f"/api/v1/organizations/{org_id}/crm/leads/{lead_id}/tasks",
        json={"title": "Send proposal deck to Priya", "priority": "high"},
        headers=headers,  # type: ignore[arg-type]
    )
    assert task_resp.status_code == 201
    task_id = task_resp.json()["id"]
    assert task_resp.json()["source_module"] == "crm"

    # Complete task via Tasks API -> CRM lead detail reflects updated task status
    done_task = await client.patch(
        f"/api/v1/organizations/{org_id}/tasks/{task_id}",
        json={"status": "completed"},
        headers=headers,  # type: ignore[arg-type]
    )
    assert done_task.status_code == 200

    lead_detail = (
        await client.get(
            f"/api/v1/organizations/{org_id}/crm/leads/{lead_id}",
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    assert lead_detail["tasks"][0]["status"] == "completed"
    assert len(lead_detail["interactions"]) == 1

    # Convert lead -> creates Company + Contact + ERPCustomer
    conv1 = await client.post(
        f"/api/v1/organizations/{org_id}/crm/leads/{lead_id}/convert",
        headers=headers,  # type: ignore[arg-type]
    )
    assert conv1.status_code == 200
    c1_data = conv1.json()
    assert c1_data["already_converted"] is False
    assert c1_data["contact"]["erp_customer_id"] == c1_data["erp_customer_id"]

    # Retry conversion -> idempotent, zero duplicate customers or contacts
    conv2 = await client.post(
        f"/api/v1/organizations/{org_id}/crm/leads/{lead_id}/convert",
        headers=headers,  # type: ignore[arg-type]
    )
    assert conv2.status_code == 200
    assert conv2.json()["already_converted"] is True
    assert conv2.json()["erp_customer_id"] == c1_data["erp_customer_id"]

    customers = (
        await client.get(
            f"/api/v1/organizations/{org_id}/erp/customers",
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    assert customers["total"] == 1

    # Pipeline & Deal stage movement
    pipeline = (
        await client.get(
            f"/api/v1/organizations/{org_id}/crm/pipeline",
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    won_stage = next(s for s in pipeline["stages"] if s["is_won"])

    deal = (
        await client.post(
            f"/api/v1/organizations/{org_id}/crm/deals",
            json={
                "title": "Verma Annual License",
                "company_id": c1_data["company"]["id"],
                "contact_id": c1_data["contact"]["id"],
                "value_amount": "24000.00",
            },
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    assert deal["status"] == "open"

    won_deal = (
        await client.patch(
            f"/api/v1/organizations/{org_id}/crm/deals/{deal['id']}",
            json={"stage_id": won_stage["id"]},
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    assert won_deal["status"] == "won"

    analytics = (
        await client.get(
            f"/api/v1/organizations/{org_id}/crm/analytics",
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    assert analytics["converted_leads"] == 1
    assert analytics["won_deals_count"] == 1
    assert analytics["won_deals_value"] == "24000.00"


async def test_crm_tenant_isolation(client: AsyncClient) -> None:
    org_a = await register_and_create_org(
        client,
        email="crma@org.io",
        full_name="CRM A",
        org_name="CRM Org A",
        org_slug="crm-org-a",
    )
    org_b = await register_and_create_org(
        client,
        email="crmb@org.io",
        full_name="CRM B",
        org_name="CRM Org B",
        org_slug="crm-org-b",
    )
    org_a_id = org_a["organization"]["id"]  # type: ignore[index]
    b_headers = org_b["headers"]  # type: ignore[assignment]

    for path in ("pipeline", "analytics", "leads", "contacts", "companies", "deals"):
        resp = await client.get(
            f"/api/v1/organizations/{org_a_id}/crm/{path}",
            headers=b_headers,  # type: ignore[arg-type]
        )
        assert resp.status_code == 403
