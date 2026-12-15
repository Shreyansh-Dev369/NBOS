"""Project Management tests: derived progress, shared tasks, object-level RBAC, tenant isolation."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

from httpx import AsyncClient
from tests.conftest import register_and_create_org


async def _invite_and_accept(
    client: AsyncClient,
    *,
    org_id: str,
    owner_headers: dict[str, str],
    email: str,
    full_name: str,
    role_id: str,
) -> tuple[str, dict[str, str]]:
    inv = (
        await client.post(
            f"/api/v1/organizations/{org_id}/invitations",
            json={"email": email, "role_id": role_id},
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
    user_id = reg["user"]["id"]
    headers = {"Authorization": f"Bearer {reg['access_token']}"}
    acc = await client.post(
        "/api/v1/invitations/accept",
        json={"token": inv["invitation_token"]},
        headers=headers,
    )
    assert acc.status_code == 200, acc.text
    return user_id, headers


async def test_project_lifecycle_derived_progress_and_shared_tasks(
    client: AsyncClient,
) -> None:
    org = await register_and_create_org(
        client,
        email="pmlead@projorg.io",
        full_name="PM Lead",
        org_name="Proj Corp",
        org_slug="proj-corp",
        enabled_modules=["tasks", "erp_core", "projects"],
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    headers = org["headers"]  # type: ignore[assignment]

    # Create ERP customer for optional project customer linkage
    cust = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/customers",
            json={"name": "Horizon Logistics", "email": "ops@horizon.io"},
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()

    # Invalid date ordering rejected
    bad_dates = await client.post(
        f"/api/v1/organizations/{org_id}/projects",
        json={
            "name": "Bad Dates",
            "start_date": str(date.today() + timedelta(days=5)),
            "target_end_date": str(date.today()),
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert bad_dates.status_code == 422

    # Create project
    proj_resp = await client.post(
        f"/api/v1/organizations/{org_id}/projects",
        json={
            "code": "PRJ-101",
            "name": "ERP Rollout",
            "description": "Deploy NBOS ERP workflows",
            "status": "active",
            "customer_id": cust["id"],
            "start_date": str(date.today()),
            "target_end_date": str(date.today() + timedelta(days=30)),
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert proj_resp.status_code == 201, proj_resp.text
    proj = proj_resp.json()
    project_id = proj["id"]
    assert proj["customer_name"] == "Horizon Logistics"
    assert proj["progress_percent"] == 0

    # Duplicate project code fails with 409
    dup_resp = await client.post(
        f"/api/v1/organizations/{org_id}/projects",
        json={"code": "PRJ-101", "name": "Duplicate Code Project"},
        headers=headers,  # type: ignore[arg-type]
    )
    assert dup_resp.status_code == 409

    # Create milestone
    ms_resp = await client.post(
        f"/api/v1/organizations/{org_id}/projects/{project_id}/milestones",
        json={
            "title": "Phase 1 Kickoff",
            "description": "Import catalog and open tasks",
            "due_date": str(date.today() + timedelta(days=7)),
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert ms_resp.status_code == 201
    milestone_id = ms_resp.json()["id"]

    # Create 2 shared tasks under project (1 overdue, 1 future)
    past_due = (datetime.now(UTC) - timedelta(days=1)).isoformat()
    t1_resp = await client.post(
        f"/api/v1/organizations/{org_id}/projects/{project_id}/tasks",
        json={
            "title": "Import vendor catalog",
            "priority": "high",
            "due_at": past_due,
            "milestone_id": milestone_id,
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert t1_resp.status_code == 201
    t1_id = t1_resp.json()["id"]

    t2_resp = await client.post(
        f"/api/v1/organizations/{org_id}/projects/{project_id}/tasks",
        json={
            "title": "Train accounting lead",
            "priority": "medium",
            "milestone_id": milestone_id,
        },
        headers=headers,  # type: ignore[arg-type]
    )
    assert t2_resp.status_code == 201
    t2_id = t2_resp.json()["id"]

    # Tasks appear in Shared Tasks module with source_module='projects'
    tasks_list = (
        await client.get(
            f"/api/v1/organizations/{org_id}/tasks?view=all",
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    assert tasks_list["total"] == 2
    assert {t["source_module"] for t in tasks_list["items"]} == {"projects"}

    # Check derived metrics: 0/2 tasks -> 0%, 1 overdue
    detail_0 = (
        await client.get(
            f"/api/v1/organizations/{org_id}/projects/{project_id}",
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    assert detail_0["total_tasks"] == 2
    assert detail_0["completed_tasks"] == 0
    assert detail_0["overdue_tasks"] == 1
    assert detail_0["progress_percent"] == 0

    # Complete task 1 via shared tasks endpoint -> progress becomes 50%
    patch1 = await client.patch(
        f"/api/v1/organizations/{org_id}/tasks/{t1_id}",
        json={"status": "completed"},
        headers=headers,  # type: ignore[arg-type]
    )
    assert patch1.status_code == 200

    detail_50 = (
        await client.get(
            f"/api/v1/organizations/{org_id}/projects/{project_id}",
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    assert detail_50["completed_tasks"] == 1
    assert detail_50["overdue_tasks"] == 0
    assert detail_50["progress_percent"] == 50

    # Complete task 2 and milestone -> progress becomes 100%
    patch2 = await client.patch(
        f"/api/v1/organizations/{org_id}/tasks/{t2_id}",
        json={"status": "completed"},
        headers=headers,  # type: ignore[arg-type]
    )
    assert patch2.status_code == 200

    ms_done = await client.patch(
        f"/api/v1/organizations/{org_id}/projects/{project_id}/milestones/{milestone_id}",
        json={"status": "completed"},
        headers=headers,  # type: ignore[arg-type]
    )
    assert ms_done.status_code == 200
    assert ms_done.json()["status"] == "completed"

    comment_resp = await client.post(
        f"/api/v1/organizations/{org_id}/projects/{project_id}/comments",
        json={"body": "Phase 1 milestone completed on schedule."},
        headers=headers,  # type: ignore[arg-type]
    )
    assert comment_resp.status_code == 201

    detail_100 = (
        await client.get(
            f"/api/v1/organizations/{org_id}/projects/{project_id}",
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()
    assert detail_100["progress_percent"] == 100
    assert detail_100["completed_milestones"] == 1
    assert len(detail_100["comments"]) == 1
    assert any(a["event_type"] == "project.task_created" for a in detail_100["activities"])


async def test_project_object_level_rbac_and_tenant_isolation(
    client: AsyncClient,
) -> None:
    org_a = await register_and_create_org(
        client,
        email="owner@alpha-proj.io",
        full_name="Alpha Owner",
        org_name="Alpha Proj",
        org_slug="alpha-proj",
        enabled_modules=["tasks", "projects"],
    )
    org_a_id = org_a["organization"]["id"]  # type: ignore[index]
    owner_headers = org_a["headers"]  # type: ignore[assignment]

    roles = (
        await client.get(
            f"/api/v1/organizations/{org_a_id}/roles",
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    emp_role = next(r for r in roles if r["slug"] == "employee")

    # Create a custom role with projects.read + projects.write (not projects.manage)
    writer_role_resp = await client.post(
        f"/api/v1/organizations/{org_a_id}/roles",
        json={
            "name": "Project Writer",
            "slug": "project-writer",
            "description": "Has RBAC projects.write but subject to project viewer check",
            "permissions": ["org.read", "modules.read", "projects.read", "projects.write"],
        },
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert writer_role_resp.status_code == 201
    writer_role_id = writer_role_resp.json()["id"]

    alice_id, alice_headers = await _invite_and_accept(
        client,
        org_id=org_a_id,
        owner_headers=owner_headers,  # type: ignore[arg-type]
        email="alice@alpha-proj.io",
        full_name="Alice Employee",
        role_id=emp_role["id"],
    )
    bob_id, bob_headers = await _invite_and_accept(
        client,
        org_id=org_a_id,
        owner_headers=owner_headers,  # type: ignore[arg-type]
        email="bob@alpha-proj.io",
        full_name="Bob Viewer",
        role_id=writer_role_id,
    )

    project = (
        await client.post(
            f"/api/v1/organizations/{org_a_id}/projects",
            json={"name": "Confidential Initiative", "status": "active"},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    project_id = project["id"]

    # Non-member employee Alice cannot list or read Confidential Initiative
    alice_list = (
        await client.get(
            f"/api/v1/organizations/{org_a_id}/projects",
            headers=alice_headers,
        )
    ).json()
    assert alice_list["total"] == 0
    alice_get = await client.get(
        f"/api/v1/organizations/{org_a_id}/projects/{project_id}",
        headers=alice_headers,
    )
    assert alice_get.status_code == 403

    # Add Alice as contributor & Bob as viewer
    add_alice = await client.post(
        f"/api/v1/organizations/{org_a_id}/projects/{project_id}/members",
        json={"user_id": alice_id, "project_role": "contributor"},
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert add_alice.status_code == 201

    add_bob = await client.post(
        f"/api/v1/organizations/{org_a_id}/projects/{project_id}/members",
        json={"user_id": bob_id, "project_role": "viewer"},
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert add_bob.status_code == 201

    # Alice receives assignment notification and can now read + comment
    alice_notifs = (
        await client.get(
            f"/api/v1/organizations/{org_a_id}/notifications",
            headers=alice_headers,
        )
    ).json()
    assert any("project" in n["title"].lower() for n in alice_notifs)
    assert (
        await client.get(
            f"/api/v1/organizations/{org_a_id}/projects/{project_id}",
            headers=alice_headers,
        )
    ).status_code == 200
    assert (
        await client.post(
            f"/api/v1/organizations/{org_a_id}/projects/{project_id}/comments",
            json={"body": "Ready to contribute!"},
            headers=alice_headers,
        )
    ).status_code == 201

    # Bob is a project viewer -> read succeeds, but write endpoints are blocked with 403
    assert (
        await client.get(
            f"/api/v1/organizations/{org_a_id}/projects/{project_id}",
            headers=bob_headers,
        )
    ).status_code == 200
    assert (
        await client.patch(
            f"/api/v1/organizations/{org_a_id}/projects/{project_id}",
            json={"name": "Should Fail"},
            headers=bob_headers,
        )
    ).status_code == 403
    assert (
        await client.post(
            f"/api/v1/organizations/{org_a_id}/projects/{project_id}/milestones",
            json={"title": "Blocked Milestone"},
            headers=bob_headers,
        )
    ).status_code == 403
    assert (
        await client.post(
            f"/api/v1/organizations/{org_a_id}/projects/{project_id}/tasks",
            json={"title": "Blocked Task"},
            headers=bob_headers,
        )
    ).status_code == 403

    # Cross-tenant Org B isolation check
    org_b = await register_and_create_org(
        client,
        email="other@beta-proj.io",
        full_name="Beta Owner",
        org_name="Beta Proj",
        org_slug="beta-proj",
        enabled_modules=["tasks", "projects"],
    )
    b_headers = org_b["headers"]  # type: ignore[assignment]
    cross_get = await client.get(
        f"/api/v1/organizations/{org_a_id}/projects/{project_id}",
        headers=b_headers,  # type: ignore[arg-type]
    )
    assert cross_get.status_code == 403
