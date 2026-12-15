"""Automated cross-tenant isolation attack suite."""

from __future__ import annotations

from httpx import AsyncClient
from tests.conftest import register_and_create_org


async def test_cross_tenant_access_is_strictly_rejected(client: AsyncClient) -> None:
    org_a = await register_and_create_org(
        client,
        email="alice@orga.com",
        full_name="Alice A",
        org_name="Alpha Corp",
        org_slug="alpha-corp",
    )
    org_b = await register_and_create_org(
        client,
        email="bob@orgb.com",
        full_name="Bob B",
        org_name="Beta Corp",
        org_slug="beta-corp",
    )

    org_a_id = org_a["organization"]["id"]  # type: ignore[index]
    alice_headers = org_a["headers"]  # type: ignore[assignment]
    bob_headers = org_b["headers"]  # type: ignore[assignment]

    # Alice creates a business record and an AI knowledge source inside Org A
    rec_resp = await client.post(
        f"/api/v1/organizations/{org_a_id}/records",
        json={
            "module_code": "crm",
            "record_type": "lead",
            "title": "Confidential Alpha Lead",
            "status": "open",
            "data_json": {"deal_value": 95000},
        },
        headers=alice_headers,  # type: ignore[arg-type]
    )
    assert rec_resp.status_code == 201
    alice_record_id = rec_resp.json()["id"]

    kb_resp = await client.post(
        f"/api/v1/organizations/{org_a_id}/ai/knowledge",
        json={"title": "Alpha Pricing Playbook", "source_type": "document"},
        headers=alice_headers,  # type: ignore[arg-type]
    )
    assert kb_resp.status_code == 201

    # Bob attempts direct access to every Org A resource — every probe MUST fail
    probes = [
        ("GET", f"/api/v1/organizations/{org_a_id}", None),
        ("PATCH", f"/api/v1/organizations/{org_a_id}", {"name": "Hijacked"}),
        ("GET", f"/api/v1/organizations/{org_a_id}/members", None),
        ("GET", f"/api/v1/organizations/{org_a_id}/roles", None),
        ("GET", f"/api/v1/organizations/{org_a_id}/modules", None),
        ("PUT", f"/api/v1/organizations/{org_a_id}/modules/finance", {"enabled": True}),
        ("GET", f"/api/v1/organizations/{org_a_id}/audit-events", None),
        ("GET", f"/api/v1/organizations/{org_a_id}/notifications", None),
        ("GET", f"/api/v1/organizations/{org_a_id}/records", None),
        ("GET", f"/api/v1/organizations/{org_a_id}/records/{alice_record_id}", None),
        (
            "POST",
            f"/api/v1/organizations/{org_a_id}/records",
            {"module_code": "tasks", "record_type": "task", "title": "Injected"},
        ),
        ("GET", f"/api/v1/organizations/{org_a_id}/integrations", None),
        ("GET", f"/api/v1/organizations/{org_a_id}/ai/status", None),
        ("GET", f"/api/v1/organizations/{org_a_id}/ai/knowledge", None),
        (
            "POST",
            f"/api/v1/organizations/{org_a_id}/ai/knowledge",
            {"title": "Injected Knowledge"},
        ),
    ]

    for method, url, payload in probes:
        resp = await client.request(
            method,
            url,
            json=payload,
            headers=bob_headers,  # type: ignore[arg-type]
        )
        assert resp.status_code == 403, f"Expected 403 for {method} {url}, got {resp.status_code}"

    # Switch endpoint must also reject switching to an org the user does not belong to
    switch_resp = await client.post(
        f"/api/v1/organizations/{org_a_id}/switch",
        headers=bob_headers,  # type: ignore[arg-type]
    )
    assert switch_resp.status_code == 404


async def test_dual_membership_user_permissions_do_not_bleed_across_tenants(
    client: AsyncClient,
) -> None:
    # Alice owns Org A; Carol owns Org B and is invited as Employee in Org A
    org_a = await register_and_create_org(
        client,
        email="alice2@orga.com",
        full_name="Alice Owner",
        org_name="Org A",
        org_slug="org-a-isolation",
    )
    org_b = await register_and_create_org(
        client,
        email="carol@orgb.com",
        full_name="Carol Dual",
        org_name="Org B",
        org_slug="org-b-isolation",
    )

    org_a_id = org_a["organization"]["id"]  # type: ignore[index]
    org_b_id = org_b["organization"]["id"]  # type: ignore[index]
    alice_headers = org_a["headers"]  # type: ignore[assignment]
    carol_headers = org_b["headers"]  # type: ignore[assignment]

    roles_resp = await client.get(
        f"/api/v1/organizations/{org_a_id}/roles",
        headers=alice_headers,  # type: ignore[arg-type]
    )
    employee_role = next(r for r in roles_resp.json() if r["slug"] == "employee")

    inv_resp = await client.post(
        f"/api/v1/organizations/{org_a_id}/invitations",
        json={"email": "carol@orgb.com", "role_id": employee_role["id"]},
        headers=alice_headers,  # type: ignore[arg-type]
    )
    assert inv_resp.status_code == 201
    invite_token = inv_resp.json()["invitation_token"]

    accept_resp = await client.post(
        "/api/v1/invitations/accept",
        json={"token": invite_token},
        headers=carol_headers,  # type: ignore[arg-type]
    )
    assert accept_resp.status_code == 200

    # Carol IS Owner in Org B -> can configure Org B modules
    ok_b = await client.put(
        f"/api/v1/organizations/{org_b_id}/modules/finance",
        json={"enabled": True},
        headers=carol_headers,  # type: ignore[arg-type]
    )
    assert ok_b.status_code == 200

    # Carol is ONLY Employee in Org A -> MUST be denied Org A module config & audit logs
    denied_a_mod = await client.put(
        f"/api/v1/organizations/{org_a_id}/modules/finance",
        json={"enabled": True},
        headers=carol_headers,  # type: ignore[arg-type]
    )
    assert denied_a_mod.status_code == 403

    denied_a_audit = await client.get(
        f"/api/v1/organizations/{org_a_id}/audit-events",
        headers=carol_headers,  # type: ignore[arg-type]
    )
    assert denied_a_audit.status_code == 403
