"""RBAC enforcement, custom roles, invitation workflow, and owner-protection tests."""

from __future__ import annotations

from httpx import AsyncClient
from tests.conftest import register_and_create_org


async def test_rbac_custom_roles_and_last_owner_protection(client: AsyncClient) -> None:
    owner_ctx = await register_and_create_org(
        client,
        email="owner@acme.io",
        full_name="Owner User",
        org_name="Acme Systems",
        org_slug="acme-systems",
    )
    org_id = owner_ctx["organization"]["id"]  # type: ignore[index]
    owner_headers = owner_ctx["headers"]  # type: ignore[assignment]

    # Create a custom role with strictly limited permissions
    custom_role_resp = await client.post(
        f"/api/v1/organizations/{org_id}/roles",
        json={
            "slug": "auditor",
            "name": "Compliance Auditor",
            "description": "Read-only audit and org profile access",
            "permissions": ["org.read", "audit.read", "modules.read"],
        },
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert custom_role_resp.status_code == 201
    auditor_role = custom_role_resp.json()

    # Invite user into custom role
    inv = await client.post(
        f"/api/v1/organizations/{org_id}/invitations",
        json={"email": "auditor@acme.io", "role_id": auditor_role["id"]},
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert inv.status_code == 201
    inv_token = inv.json()["invitation_token"]

    # Auditor registers and accepts invite
    auditor_reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "auditor@acme.io",
            "full_name": "Auditor User",
            "password": "StrongPassword123",
        },
    )
    auditor_headers = {"Authorization": f"Bearer {auditor_reg.json()['access_token']}"}
    acc = await client.post(
        "/api/v1/invitations/accept",
        json={"token": inv_token},
        headers=auditor_headers,
    )
    assert acc.status_code == 200

    # Auditor CAN read audit-events, CANNOT create CRM records or configure modules
    audit_ok = await client.get(
        f"/api/v1/organizations/{org_id}/audit-events",
        headers=auditor_headers,
    )
    assert audit_ok.status_code == 200
    assert audit_ok.json()["total"] >= 2

    crm_denied = await client.post(
        f"/api/v1/organizations/{org_id}/records",
        json={"module_code": "crm", "record_type": "lead", "title": "Blocked"},
        headers=auditor_headers,
    )
    assert crm_denied.status_code == 403

    # Last active owner cannot be demoted or suspended
    members_resp = await client.get(
        f"/api/v1/organizations/{org_id}/members",
        headers=owner_headers,  # type: ignore[arg-type]
    )
    owner_member = next(m for m in members_resp.json() if m["role_slug"] == "owner")
    demote_resp = await client.patch(
        f"/api/v1/organizations/{org_id}/members/{owner_member['membership_id']}",
        json={"role_id": auditor_role["id"]},
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert demote_resp.status_code == 409
