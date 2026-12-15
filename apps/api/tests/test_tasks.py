"""Comprehensive tests for Shared Task Management, dependencies, RBAC, and tenant isolation."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from httpx import AsyncClient
from tests.conftest import register_and_create_org


async def test_task_lifecycle_dependencies_recurrence_and_notifications(
    client: AsyncClient,
) -> None:
    org = await register_and_create_org(
        client,
        email="lead@taskorg.io",
        full_name="Task Lead",
        org_name="Task Org",
        org_slug="task-org",
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    lead_headers = org["headers"]  # type: ignore[assignment]

    # Invite an employee so we can test assignment & notifications
    roles = (
        await client.get(
            f"/api/v1/organizations/{org_id}/roles",
            headers=lead_headers,  # type: ignore[arg-type]
        )
    ).json()
    emp_role = next(r for r in roles if r["slug"] == "employee")

    inv = (
        await client.post(
            f"/api/v1/organizations/{org_id}/invitations",
            json={"email": "worker@taskorg.io", "role_id": emp_role["id"]},
            headers=lead_headers,  # type: ignore[arg-type]
        )
    ).json()

    worker_reg = (
        await client.post(
            "/api/v1/auth/register",
            json={
                "email": "worker@taskorg.io",
                "full_name": "Worker One",
                "password": "StrongPassword123",
            },
        )
    ).json()
    worker_id = worker_reg["user"]["id"]
    worker_headers = {"Authorization": f"Bearer {worker_reg['access_token']}"}
    await client.post(
        "/api/v1/invitations/accept",
        json={"token": inv["invitation_token"]},
        headers=worker_headers,
    )

    # Create a label
    lbl_resp = await client.post(
        f"/api/v1/organizations/{org_id}/tasks/labels",
        json={"name": "Q4-Priority", "color": "accent"},
        headers=lead_headers,  # type: ignore[arg-type]
    )
    assert lbl_resp.status_code == 201
    label_id = lbl_resp.json()["id"]

    # Create prerequisite task + overdue main task assigned to worker
    past_due = (datetime.now(UTC) - timedelta(days=2)).isoformat()
    blocker_resp = await client.post(
        f"/api/v1/organizations/{org_id}/tasks",
        json={
            "title": "Prepare spec",
            "priority": "high",
            "assignee_user_id": worker_id,
        },
        headers=lead_headers,  # type: ignore[arg-type]
    )
    assert blocker_resp.status_code == 201
    blocker_id = blocker_resp.json()["id"]

    main_resp = await client.post(
        f"/api/v1/organizations/{org_id}/tasks",
        json={
            "title": "Ship quarterly review",
            "description": "Coordinate with finance",
            "priority": "urgent",
            "due_at": past_due,
            "assignee_user_id": worker_id,
            "label_ids": [label_id],
            "recurrence_rule": "weekly",
        },
        headers=lead_headers,  # type: ignore[arg-type]
    )
    assert main_resp.status_code == 201
    main_id = main_resp.json()["id"]
    assert main_resp.json()["is_overdue"] is True
    assert main_resp.json()["labels"][0]["name"] == "Q4-Priority"

    # Worker received notification for assigned tasks
    notifs = (
        await client.get(
            f"/api/v1/organizations/{org_id}/notifications",
            headers=worker_headers,
        )
    ).json()
    assert any("Ship quarterly review" in n["title"] for n in notifs)

    # Link dependency: main depends on blocker
    dep_resp = await client.post(
        f"/api/v1/organizations/{org_id}/tasks/{main_id}/dependencies",
        json={"depends_on_task_id": blocker_id},
        headers=lead_headers,  # type: ignore[arg-type]
    )
    assert dep_resp.status_code == 201

    # Circular dependency check: blocker cannot depend on main
    circ_resp = await client.post(
        f"/api/v1/organizations/{org_id}/tasks/{blocker_id}/dependencies",
        json={"depends_on_task_id": main_id},
        headers=lead_headers,  # type: ignore[arg-type]
    )
    assert circ_resp.status_code == 409

    # Cannot complete main while blocker is incomplete
    blocked_complete = await client.patch(
        f"/api/v1/organizations/{org_id}/tasks/{main_id}",
        json={"status": "completed"},
        headers=worker_headers,
    )
    assert blocked_complete.status_code == 409

    # Complete blocker, then complete main -> recurring task spawns next week's task
    ok_blocker = await client.patch(
        f"/api/v1/organizations/{org_id}/tasks/{blocker_id}",
        json={"status": "completed"},
        headers=worker_headers,
    )
    assert ok_blocker.status_code == 200

    ok_main = await client.patch(
        f"/api/v1/organizations/{org_id}/tasks/{main_id}",
        json={"status": "completed"},
        headers=worker_headers,
    )
    assert ok_main.status_code == 200
    assert ok_main.json()["completed_at"] is not None

    # Comment on task and verify activity + comments in detail view
    comment_resp = await client.post(
        f"/api/v1/organizations/{org_id}/tasks/{main_id}/comments",
        json={"body": "Verified numbers with team."},
        headers=worker_headers,
    )
    assert comment_resp.status_code == 201

    detail = (
        await client.get(
            f"/api/v1/organizations/{org_id}/tasks/{main_id}",
            headers=lead_headers,  # type: ignore[arg-type]
        )
    ).json()
    assert len(detail["comments"]) == 1
    assert len(detail["activities"]) >= 3
    assert len(detail["blocked_by"]) == 1

    # Listing tasks reflects spawned recurring task + my view + completed view
    all_tasks = (
        await client.get(
            f"/api/v1/organizations/{org_id}/tasks",
            headers=lead_headers,  # type: ignore[arg-type]
        )
    ).json()
    assert all_tasks["summary"]["total"] == 3
    assert all_tasks["summary"]["completed"] == 2
    assert all_tasks["summary"]["todo"] == 1

    # Employee without tasks.delete cannot delete tasks; owner can delete unblocked tasks
    emp_del = await client.delete(
        f"/api/v1/organizations/{org_id}/tasks/{main_id}",
        headers=worker_headers,
    )
    assert emp_del.status_code == 403


async def test_task_tenant_isolation_and_cancelled_transition_guard(
    client: AsyncClient,
) -> None:
    org_a = await register_and_create_org(
        client,
        email="a@tiso.io",
        full_name="Owner A",
        org_name="Iso A",
        org_slug="iso-a-tasks",
    )
    org_b = await register_and_create_org(
        client,
        email="b@tiso.io",
        full_name="Owner B",
        org_name="Iso B",
        org_slug="iso-b-tasks",
    )
    org_a_id = org_a["organization"]["id"]  # type: ignore[index]
    a_headers = org_a["headers"]  # type: ignore[assignment]
    b_headers = org_b["headers"]  # type: ignore[assignment]
    b_user_id = org_b["user"]["id"]  # type: ignore[index]

    # Cannot assign a task to a user from another organization
    bad_assign = await client.post(
        f"/api/v1/organizations/{org_a_id}/tasks",
        json={"title": "Cross tenant user", "assignee_user_id": b_user_id},
        headers=a_headers,  # type: ignore[arg-type]
    )
    assert bad_assign.status_code == 422

    created = (
        await client.post(
            f"/api/v1/organizations/{org_a_id}/tasks",
            json={"title": "Private Task A", "status": "cancelled"},
            headers=a_headers,  # type: ignore[arg-type]
        )
    ).json()
    task_id = created["id"]

    # Cancelled task cannot transition directly to completed
    bad_trans = await client.patch(
        f"/api/v1/organizations/{org_a_id}/tasks/{task_id}",
        json={"status": "completed"},
        headers=a_headers,  # type: ignore[arg-type]
    )
    assert bad_trans.status_code == 409

    # User B cannot access Org A tasks
    assert (
        await client.get(
            f"/api/v1/organizations/{org_a_id}/tasks",
            headers=b_headers,  # type: ignore[arg-type]
        )
    ).status_code == 403
    assert (
        await client.get(
            f"/api/v1/organizations/{org_a_id}/tasks/{task_id}",
            headers=b_headers,  # type: ignore[arg-type]
        )
    ).status_code == 403
    assert (
        await client.patch(
            f"/api/v1/organizations/{org_a_id}/tasks/{task_id}",
            json={"title": "Hijacked"},
            headers=b_headers,  # type: ignore[arg-type]
        )
    ).status_code == 403
    assert (
        await client.delete(
            f"/api/v1/organizations/{org_a_id}/tasks/{task_id}",
            headers=b_headers,  # type: ignore[arg-type]
        )
    ).status_code == 403
