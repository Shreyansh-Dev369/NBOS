"""Tests for Prompt 03 backend extensions: search, profile, sessions, notifications, dashboard."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

from httpx import AsyncClient
from tests.conftest import register_and_create_org


async def test_global_search_respects_modules_rbac_object_access_and_tenant_isolation(
    client: AsyncClient,
) -> None:
    org = await register_and_create_org(
        client,
        email="owner@searchcorp.io",
        full_name="Search Owner",
        org_name="Search Corp",
        org_slug="search-corp",
        enabled_modules=["tasks", "erp_core", "crm", "finance", "projects"],
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    owner_headers = org["headers"]  # type: ignore[assignment]

    # Invite an employee (no finance.read, project access restricted unless member)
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
            json={"email": "emp@searchcorp.io", "role_id": emp_role["id"]},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    emp_reg = (
        await client.post(
            "/api/v1/auth/register",
            json={
                "email": "emp@searchcorp.io",
                "full_name": "Search Employee",
                "password": "StrongPass123!",
            },
        )
    ).json()
    emp_headers = {"Authorization": f"Bearer {emp_reg['access_token']}"}
    assert (
        await client.post(
            "/api/v1/invitations/accept",
            json={"token": inv["invitation_token"]},
            headers=emp_headers,
        )
    ).status_code == 200

    # Create searchable records containing "Helios"
    await client.post(
        f"/api/v1/organizations/{org_id}/tasks",
        json={"title": "Helios audit task", "priority": "high"},
        headers=owner_headers,  # type: ignore[arg-type]
    )
    lead_res = await client.post(
        f"/api/v1/organizations/{org_id}/crm/leads",
        json={
            "full_name": "Helios Lead",
            "email": "helios@client.io",
            "company_name": "Helios Industrial",
        },
        headers=owner_headers,  # type: ignore[arg-type]
    )
    lead_id = lead_res.json()["id"]
    conv = (
        await client.post(
            f"/api/v1/organizations/{org_id}/crm/leads/{lead_id}/convert",
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    cust_id = conv["erp_customer_id"]

    await client.post(
        f"/api/v1/organizations/{org_id}/finance/invoices",
        json={
            "customer_id": cust_id,
            "issue_date": str(date.today()),
            "due_date": str(date.today() + timedelta(days=7)),
            "notes": "Helios billing agreement",
            "items": [
                {
                    "description": "Helios Annual Support",
                    "quantity": "1.000",
                    "unit_price": "900.00",
                    "tax_rate_percent": "0.00",
                }
            ],
        },
        headers=owner_headers,  # type: ignore[arg-type]
    )
    # Project NOT shared with employee
    await client.post(
        f"/api/v1/organizations/{org_id}/projects",
        json={"name": "Helios Confidential Rollout", "status": "active"},
        headers=owner_headers,  # type: ignore[arg-type]
    )

    # Owner finds Tasks, Projects, CRM, ERP, Finance
    owner_search = await client.get(
        f"/api/v1/organizations/{org_id}/search?q=Helios",
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert owner_search.status_code == 200, owner_search.text
    owner_data = owner_search.json()
    group_keys = {g["group_key"] for g in owner_data["groups"]}
    assert {"tasks", "projects", "crm", "erp_core", "finance"}.issubset(group_keys)

    # Employee must NOT see Finance or unshared Confidential Project
    emp_search = await client.get(
        f"/api/v1/organizations/{org_id}/search?q=Helios",
        headers=emp_headers,
    )
    assert emp_search.status_code == 200
    emp_groups = {g["group_key"] for g in emp_search.json()["groups"]}
    assert "finance" not in emp_groups
    assert "projects" not in emp_groups
    assert "tasks" in emp_groups
    assert "crm" in emp_groups

    # Wildcard SQL characters (%) must be escaped and not match everything
    wildcard_search = await client.get(
        f"/api/v1/organizations/{org_id}/search?q=%25",
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert wildcard_search.status_code == 200
    assert wildcard_search.json()["total"] == 0

    # Cross-tenant isolation check
    org_b = await register_and_create_org(
        client,
        email="other@searchiso.io",
        full_name="Other Owner",
        org_name="Other Search Corp",
        org_slug="other-search-corp",
    )
    cross_search = await client.get(
        f"/api/v1/organizations/{org_id}/search?q=Helios",
        headers=org_b["headers"],  # type: ignore[arg-type]
    )
    assert cross_search.status_code == 403


async def test_user_profile_preferences_sessions_and_notifications_read_all(
    client: AsyncClient,
) -> None:
    org = await register_and_create_org(
        client,
        email="prefs@nbos.io",
        full_name="Prefs User",
        org_name="Prefs Org",
        org_slug="prefs-org",
        enabled_modules=["tasks", "erp_core", "crm", "finance", "projects"],
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    headers = org["headers"]  # type: ignore[assignment]

    # Update profile & preferences
    patch_resp = await client.patch(
        "/api/v1/auth/me",
        json={
            "full_name": "Updated Executive",
            "preferences": {
                "theme": "dark",
                "sidebar_collapsed": True,
                "date_format": "short",
                "density": "compact",
            },
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert patch_resp.status_code == 200, patch_resp.text
    updated = patch_resp.json()
    assert updated["full_name"] == "Updated Executive"
    assert updated["preferences"]["theme"] == "dark"
    assert updated["preferences"]["sidebar_collapsed"] is True

    # Invalid preference key rejected with 422
    bad_pref = await client.patch(
        "/api/v1/auth/me",
        json={"preferences": {"unknown_key": "value"}},
        headers=headers,  # type: ignore[arg-type]
    )
    assert bad_pref.status_code == 422

    # List active sessions and create a second login session then revoke it
    login2 = await client.post(
        "/api/v1/auth/login",
        json={"email": "prefs@nbos.io", "password": "StrongPass123!"},
    )
    assert login2.status_code == 200
    sessions_resp = await client.get("/api/v1/auth/sessions", headers=headers)  # type: ignore[arg-type]
    assert sessions_resp.status_code == 200
    sessions = sessions_resp.json()
    assert len(sessions) == 2
    other_session = next(s for s in sessions if not s["is_current"])
    revoke_resp = await client.post(
        f"/api/v1/auth/sessions/{other_session['id']}/revoke",
        headers=headers,  # type: ignore[arg-type]
    )
    assert revoke_resp.status_code == 204
    sessions_after = (
        await client.get("/api/v1/auth/sessions", headers=headers)  # type: ignore[arg-type]
    ).json()
    assert len(sessions_after) == 1

    # Change password and verify new password works
    pw_resp = await client.post(
        "/api/v1/auth/change-password",
        json={
            "current_password": "StrongPass123!",
            "new_password": "EvenStrongerPass456!",
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert pw_resp.status_code == 204
    login_new = await client.post(
        "/api/v1/auth/login",
        json={"email": "prefs@nbos.io", "password": "EvenStrongerPass456!"},
    )
    assert login_new.status_code == 200

    # Mark all notifications read
    notifs_before = (
        await client.get(
            f"/api/v1/organizations/{org_id}/notifications?unread_only=true",
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    assert len(notifs_before) >= 1
    read_all = await client.post(
        f"/api/v1/organizations/{org_id}/notifications/read-all",
        headers=headers,  # type: ignore[arg-type]
    )
    assert read_all.status_code == 200
    assert read_all.json()["updated_count"] >= 1
    notifs_after = (
        await client.get(
            f"/api/v1/organizations/{org_id}/notifications?unread_only=true",
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    assert len(notifs_after) == 0


async def test_enriched_dashboard_attention_and_activity_feed(
    client: AsyncClient,
) -> None:
    org = await register_and_create_org(
        client,
        email="dash@nbos.io",
        full_name="Dash Owner",
        org_name="Dash Corp",
        org_slug="dash-corp",
        enabled_modules=["tasks", "erp_core", "crm", "finance", "projects"],
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    owner_id = org["user"]["id"]  # type: ignore[index]
    headers = org["headers"]  # type: ignore[assignment]

    yesterday = (datetime.now(UTC) - timedelta(days=1)).isoformat()
    today_eod = datetime.now(UTC).replace(hour=23, minute=0, second=0, microsecond=0).isoformat()

    await client.post(
        f"/api/v1/organizations/{org_id}/tasks",
        json={
            "title": "Overdue compliance check",
            "priority": "urgent",
            "assignee_user_id": owner_id,
            "due_at": yesterday,
        },
        headers=headers,  # type: ignore[arg-type]
    )
    await client.post(
        f"/api/v1/organizations/{org_id}/tasks",
        json={
            "title": "Today review item",
            "priority": "medium",
            "assignee_user_id": owner_id,
            "due_at": today_eod,
        },
        headers=headers,  # type: ignore[arg-type]
    )

    dash_resp = await client.get(
        f"/api/v1/organizations/{org_id}/dashboard/summary",
        headers=headers,  # type: ignore[arg-type]
    )
    assert dash_resp.status_code == 200
    d = dash_resp.json()
    assert d["tasks"]["my_overdue_count"] == 1
    assert d["tasks"]["my_due_today_count"] == 1
    assert d["tasks"]["my_open_count"] == 2
    assert any(a["kind"] == "overdue_task" for a in d["attention_items"])
    assert len(d["recent_activity"]) >= 2
    assert all(item["actor_name"] for item in d["recent_activity"])
