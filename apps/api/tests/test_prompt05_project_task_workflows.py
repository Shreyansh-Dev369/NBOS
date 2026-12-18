"""Prompt 05 comprehensive backend tests: Projects, Tasks, Milestones, RBAC & Cross-Module."""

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


async def test_project_lifecycle_closed_guard_overview_and_delete(
    client: AsyncClient,
) -> None:
    org = await register_and_create_org(
        client,
        email="pm-owner@nbos.io",
        full_name="PM Owner",
        org_name="Atlas Delivery",
        org_slug="atlas-delivery",
        enabled_modules=["tasks", "projects", "crm", "erp_core", "finance"],
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    owner_headers = org["headers"]  # type: ignore[assignment]

    lead_id, lead_headers = await _invite_member(
        client,
        org_id=org_id,
        owner_headers=owner_headers,
        email="lead@atlas.io",
        full_name="Delivery Lead",
        role_slug="employee",
    )
    viewer_id, viewer_headers = await _invite_member(
        client,
        org_id=org_id,
        owner_headers=owner_headers,
        email="viewer@atlas.io",
        full_name="Observer User",
        role_slug="employee",
    )

    # Create project in planned state with an explicit member and target date
    yesterday = date.today() - timedelta(days=1)
    create_resp = await client.post(
        f"/api/v1/organizations/{org_id}/projects",
        json={
            "code": "ATL-100",
            "name": "Atlas Onboarding",
            "description": "Structured customer onboarding",
            "status": "planned",
            "priority": "high",
            "start_date": str(yesterday - timedelta(days=5)),
            "target_end_date": str(yesterday),
            "member_user_ids": [lead_id],
        },
        headers=owner_headers,
    )
    assert create_resp.status_code == 201, create_resp.text
    proj = create_resp.json()
    project_id = proj["id"]
    assert proj["status"] == "planned"
    assert proj["priority"] == "high"
    assert proj["is_delayed"] is True
    assert len(proj["members"]) == 2

    # Member notification was created for lead_id
    lead_notifs = (
        await client.get(
            f"/api/v1/organizations/{org_id}/notifications", headers=lead_headers
        )
    ).json()
    assert any(project_id in (n.get("action_url") or "") for n in lead_notifs)

    # Summary endpoint reflects planned and delayed counts accurately
    summary = (
        await client.get(
            f"/api/v1/organizations/{org_id}/projects/summary", headers=owner_headers
        )
    ).json()
    assert summary["total_projects"] == 1
    assert summary["planned_projects"] == 1
    assert summary["active_projects"] == 0
    assert summary["delayed_projects_count"] == 1

    # Non-member employee without projects.manage cannot see project or its summary
    viewer_summary = (
        await client.get(
            f"/api/v1/organizations/{org_id}/projects/summary", headers=viewer_headers
        )
    ).json()
    assert viewer_summary["total_projects"] == 0
    viewer_get = await client.get(
        f"/api/v1/organizations/{org_id}/projects/{project_id}", headers=viewer_headers
    )
    assert viewer_get.status_code == 403

    # Invalid lifecycle transition: planned -> completed must be rejected
    bad_transition = await client.patch(
        f"/api/v1/organizations/{org_id}/projects/{project_id}",
        json={"status": "completed"},
        headers=owner_headers,
    )
    assert bad_transition.status_code == 409

    # Valid transitions: planned -> active -> completed
    to_active = await client.patch(
        f"/api/v1/organizations/{org_id}/projects/{project_id}",
        json={"status": "active"},
        headers=owner_headers,
    )
    assert to_active.status_code == 200
    assert to_active.json()["status"] == "active"

    # Add a project task while active
    ptask = await client.post(
        f"/api/v1/organizations/{org_id}/projects/{project_id}/tasks",
        json={"title": "Provision tenant environment", "priority": "high"},
        headers=owner_headers,
    )
    assert ptask.status_code == 201
    ptask_id = ptask.json()["id"]

    # Complete the project
    to_completed = await client.patch(
        f"/api/v1/organizations/{org_id}/projects/{project_id}",
        json={"status": "completed"},
        headers=owner_headers,
    )
    assert to_completed.status_code == 200
    assert to_completed.json()["status"] == "completed"
    assert to_completed.json()["is_delayed"] is False

    # Closed project rejects metadata edits & new work unless reopened
    closed_edit = await client.patch(
        f"/api/v1/organizations/{org_id}/projects/{project_id}",
        json={"name": "Edited Closed Name"},
        headers=owner_headers,
    )
    assert closed_edit.status_code == 409

    closed_new_task = await client.post(
        f"/api/v1/organizations/{org_id}/projects/{project_id}/tasks",
        json={"title": "Should be rejected"},
        headers=owner_headers,
    )
    assert closed_new_task.status_code == 409

    closed_new_ms = await client.post(
        f"/api/v1/organizations/{org_id}/projects/{project_id}/milestones",
        json={"title": "Should also reject"},
        headers=owner_headers,
    )
    assert closed_new_ms.status_code == 409

    # Reopen project: completed -> active, then allow edits again
    reopened = await client.patch(
        f"/api/v1/organizations/{org_id}/projects/{project_id}",
        json={"status": "active"},
        headers=owner_headers,
    )
    assert reopened.status_code == 200
    assert reopened.json()["status"] == "active"

    # Filtering & sorting on /projects
    filtered = await client.get(
        f"/api/v1/organizations/{org_id}/projects?priority=high&delayed_only=true&sort_by=priority",
        headers=owner_headers,
    )
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 1

    # Employee cannot delete project (lacks projects.delete), owner deletes & detaches tasks cleanly
    emp_del = await client.delete(
        f"/api/v1/organizations/{org_id}/projects/{project_id}",
        headers=lead_headers,
    )
    assert emp_del.status_code == 403

    owner_del = await client.delete(
        f"/api/v1/organizations/{org_id}/projects/{project_id}",
        headers=owner_headers,
    )
    assert owner_del.status_code == 204

    detached_task = await client.get(
        f"/api/v1/organizations/{org_id}/tasks/{ptask_id}",
        headers=owner_headers,
    )
    assert detached_task.status_code == 200
    assert detached_task.json()["project_id"] is None


async def test_project_members_roles_milestones_and_search(
    client: AsyncClient,
) -> None:
    org = await register_and_create_org(
        client,
        email="pm-roles@nbos.io",
        full_name="PM Director",
        org_name="Beacon Ops",
        org_slug="beacon-ops",
        enabled_modules=["tasks", "projects"],
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    owner_id = org["user"]["id"]  # type: ignore[index]
    owner_headers = org["headers"]  # type: ignore[assignment]

    emp_id, emp_headers = await _invite_member(
        client,
        org_id=org_id,
        owner_headers=owner_headers,
        email="emp@beacon.io",
        full_name="Team Employee",
        role_slug="employee",
    )
    outsider_id, outsider_headers = await _invite_member(
        client,
        org_id=org_id,
        owner_headers=owner_headers,
        email="outsider@beacon.io",
        full_name="Outsider Employee",
        role_slug="employee",
    )

    proj = (
        await client.post(
            f"/api/v1/organizations/{org_id}/projects",
            json={"code": "BCN-1", "name": "Beacon Secret Core", "status": "active"},
            headers=owner_headers,
        )
    ).json()
    project_id = proj["id"]

    # Add emp as viewer
    add_viewer = await client.post(
        f"/api/v1/organizations/{org_id}/projects/{project_id}/members",
        json={"user_id": emp_id, "project_role": "viewer"},
        headers=owner_headers,
    )
    assert add_viewer.status_code == 201
    assert add_viewer.json()["project_role"] == "viewer"

    # Viewer can read project & comment, but cannot create tasks or milestones
    assert (
        await client.get(
            f"/api/v1/organizations/{org_id}/projects/{project_id}", headers=emp_headers
        )
    ).status_code == 200
    assert (
        await client.post(
            f"/api/v1/organizations/{org_id}/projects/{project_id}/comments",
            json={"body": "Looks good from review side."},
            headers=emp_headers,
        )
    ).status_code == 201
    viewer_task_attempt = await client.post(
        f"/api/v1/organizations/{org_id}/tasks",
        json={"title": "Unauthorized viewer task", "project_id": project_id},
        headers=emp_headers,
    )
    assert viewer_task_attempt.status_code == 403

    # Non-member employee cannot even view or add members
    assert (
        await client.post(
            f"/api/v1/organizations/{org_id}/projects/{project_id}/members",
            json={"user_id": outsider_id, "project_role": "contributor"},
            headers=outsider_headers,
        )
    ).status_code == 403

    # Promote viewer -> contributor via PATCH member
    promote = await client.patch(
        f"/api/v1/organizations/{org_id}/projects/{project_id}/members/{emp_id}",
        json={"project_role": "contributor"},
        headers=owner_headers,
    )
    assert promote.status_code == 200
    assert promote.json()["project_role"] == "contributor"

    # Cannot remove project owner from membership
    rm_owner = await client.delete(
        f"/api/v1/organizations/{org_id}/projects/{project_id}/members/{owner_id}",
        headers=owner_headers,
    )
    assert rm_owner.status_code == 409

    # Milestone lifecycle: create overdue milestone with owner -> edit -> link task -> delete
    past_due = date.today() - timedelta(days=3)
    ms_resp = await client.post(
        f"/api/v1/organizations/{org_id}/projects/{project_id}/milestones",
        json={
            "title": "Helios Security Gate",
            "description": "Audit readiness checkpoint",
            "due_date": str(past_due),
            "owner_user_id": emp_id,
        },
        headers=owner_headers,
    )
    assert ms_resp.status_code == 201, ms_resp.text
    ms = ms_resp.json()
    ms_id = ms["id"]
    assert ms["is_overdue"] is True
    assert ms["owner_user_id"] == emp_id
    assert ms["owner_name"] == "Team Employee"

    # Create task linked to milestone (even via contributor on shared tasks endpoint)
    t_resp = await client.post(
        f"/api/v1/organizations/{org_id}/tasks",
        json={
            "title": "Complete SOC2 evidence",
            "project_id": project_id,
            "milestone_id": ms_id,
            "priority": "urgent",
            "estimated_hours": "6.50",
        },
        headers=emp_headers,
    )
    assert t_resp.status_code == 201, t_resp.text
    t_data = t_resp.json()
    assert t_data["milestone_id"] == ms_id
    assert t_data["milestone_title"] == "Helios Security Gate"

    detail_with_ms = (
        await client.get(
            f"/api/v1/organizations/{org_id}/projects/{project_id}",
            headers=owner_headers,
        )
    ).json()
    assert detail_with_ms["overdue_milestones"] == 1
    assert detail_with_ms["milestones"][0]["total_tasks"] == 1

    # Global search finds milestone for authorized member and hides it from outsider
    member_search = (
        await client.get(
            f"/api/v1/organizations/{org_id}/search?q=Helios",
            headers=emp_headers,
        )
    ).json()
    proj_group = next(g for g in member_search["groups"] if g["group_key"] == "projects")
    assert any(item["entity_type"] == "milestone" for item in proj_group["items"])

    outsider_search = (
        await client.get(
            f"/api/v1/organizations/{org_id}/search?q=Helios",
            headers=outsider_headers,
        )
    ).json()
    assert not any(g["group_key"] == "projects" for g in outsider_search["groups"])

    # Outsider also cannot see confidential project task on /tasks list, /tasks/{id}, or dashboard
    outsider_tasks = (
        await client.get(
            f"/api/v1/organizations/{org_id}/tasks", headers=outsider_headers
        )
    ).json()
    assert outsider_tasks["total"] == 0
    assert (
        await client.get(
            f"/api/v1/organizations/{org_id}/tasks/{t_data['id']}",
            headers=outsider_headers,
        )
    ).status_code == 403
    outsider_dash = (
        await client.get(
            f"/api/v1/organizations/{org_id}/dashboard/summary",
            headers=outsider_headers,
        )
    ).json()
    assert all(t_data["id"] not in a["href"] for a in outsider_dash["recent_activity"] if a["href"])

    # Update and complete milestone, then delete milestone (detaching task.milestone_id)
    ms_patch = await client.patch(
        f"/api/v1/organizations/{org_id}/projects/{project_id}/milestones/{ms_id}",
        json={"title": "Helios Gate v2", "status": "completed"},
        headers=owner_headers,
    )
    assert ms_patch.status_code == 200
    assert ms_patch.json()["status"] == "completed"
    assert ms_patch.json()["is_overdue"] is False

    assert (
        await client.delete(
            f"/api/v1/organizations/{org_id}/projects/{project_id}/milestones/{ms_id}",
            headers=owner_headers,
        )
    ).status_code == 204
    t_after_ms_del = (
        await client.get(
            f"/api/v1/organizations/{org_id}/tasks/{t_data['id']}",
            headers=owner_headers,
        )
    ).json()
    assert t_after_ms_del["milestone_id"] is None

    # Remove emp from project -> immediately loses access to project & project task
    assert (
        await client.delete(
            f"/api/v1/organizations/{org_id}/projects/{project_id}/members/{emp_id}",
            headers=owner_headers,
        )
    ).status_code == 204
    assert (
        await client.get(
            f"/api/v1/organizations/{org_id}/projects/{project_id}",
            headers=emp_headers,
        )
    ).status_code == 403


async def test_task_subtasks_dependencies_comments_priority_and_timezone_deadlines(
    client: AsyncClient,
) -> None:
    org = await register_and_create_org(
        client,
        email="task-ops@nbos.io",
        full_name="Task Ops Owner",
        org_name="Zenith Ops",
        org_slug="zenith-ops",
        enabled_modules=["tasks", "projects"],
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    owner_id = org["user"]["id"]  # type: ignore[index]
    owner_headers = org["headers"]  # type: ignore[assignment]

    emp_id, emp_headers = await _invite_member(
        client,
        org_id=org_id,
        owner_headers=owner_headers,
        email="dev@zenith.io",
        full_name="Developer One",
        role_slug="employee",
    )

    # Set organization timezone explicitly to Asia/Kolkata
    tz_patch = await client.patch(
        f"/api/v1/organizations/{org_id}",
        json={"timezone": "Asia/Kolkata"},
        headers=owner_headers,
    )
    assert tz_patch.status_code == 200

    # Create parent task A and blocker task X
    now = datetime.now(UTC)
    parent = (
        await client.post(
            f"/api/v1/organizations/{org_id}/tasks",
            json={
                "title": "Build API Gateway",
                "priority": "urgent",
                "assignee_user_id": emp_id,
                "start_date": str(date.today()),
                "due_at": (now + timedelta(hours=6)).isoformat(),
            },
            headers=owner_headers,
        )
    ).json()
    parent_id = parent["id"]

    blocker = (
        await client.post(
            f"/api/v1/organizations/{org_id}/tasks",
            json={
                "title": "Provision certificates",
                "priority": "low",
                "assignee_user_id": owner_id,
                "due_at": (now - timedelta(days=1)).isoformat(),
            },
            headers=owner_headers,
        )
    ).json()
    blocker_id = blocker["id"]

    # Subtask level 1 works, level 2 rejected (422)
    sub = await client.post(
        f"/api/v1/organizations/{org_id}/tasks",
        json={
            "title": "Configure rate limiting",
            "priority": "medium",
            "parent_task_id": parent_id,
            "assignee_user_id": emp_id,
        },
        headers=emp_headers,
    )
    assert sub.status_code == 201, sub.text
    sub_id = sub.json()["id"]

    nested = await client.post(
        f"/api/v1/organizations/{org_id}/tasks",
        json={"title": "Too deep", "parent_task_id": sub_id},
        headers=emp_headers,
    )
    assert nested.status_code == 422

    # Dependency: parent depends on blocker
    dep_add = await client.post(
        f"/api/v1/organizations/{org_id}/tasks/{parent_id}/dependencies",
        json={"depends_on_task_id": blocker_id},
        headers=owner_headers,
    )
    assert dep_add.status_code == 201
    dep_id = dep_add.json()["dependency_id"]

    # Reverse dependency triggers cycle rejection
    cycle = await client.post(
        f"/api/v1/organizations/{org_id}/tasks/{blocker_id}/dependencies",
        json={"depends_on_task_id": parent_id},
        headers=owner_headers,
    )
    assert cycle.status_code == 409

    # Blocked task transition: parent cannot complete directly while blocker is open
    blocked_complete = await client.patch(
        f"/api/v1/organizations/{org_id}/tasks/{parent_id}",
        json={"status": "completed"},
        headers=owner_headers,
    )
    assert blocked_complete.status_code == 409

    # Move in_progress -> blocked -> reject blocked->completed (409) -> in_progress
    assert (
        await client.patch(
            f"/api/v1/organizations/{org_id}/tasks/{parent_id}",
            json={"status": "in_progress"},
            headers=owner_headers,
        )
    ).status_code == 200
    assert (
        await client.patch(
            f"/api/v1/organizations/{org_id}/tasks/{parent_id}",
            json={"status": "blocked"},
            headers=owner_headers,
        )
    ).status_code == 200
    assert (
        await client.patch(
            f"/api/v1/organizations/{org_id}/tasks/{parent_id}",
            json={"status": "completed"},
            headers=owner_headers,
        )
    ).status_code == 409
    assert (
        await client.patch(
            f"/api/v1/organizations/{org_id}/tasks/{parent_id}",
            json={"status": "in_progress"},
            headers=owner_headers,
        )
    ).status_code == 200

    # Blocker detail exposes reverse `blocks` list
    blocker_detail = (
        await client.get(
            f"/api/v1/organizations/{org_id}/tasks/{blocker_id}",
            headers=owner_headers,
        )
    ).json()
    assert len(blocker_detail["blocks"]) == 1
    assert blocker_detail["blocks"][0]["task_id"] == parent_id

    # Complete blocker -> unblocks parent -> remove dependency or complete parent
    assert (
        await client.patch(
            f"/api/v1/organizations/{org_id}/tasks/{blocker_id}",
            json={"status": "completed"},
            headers=owner_headers,
        )
    ).status_code == 200

    # Completed task with past due_at must NEVER be counted as overdue
    after_done_list = (
        await client.get(
            f"/api/v1/organizations/{org_id}/tasks?view=overdue",
            headers=owner_headers,
        )
    ).json()
    assert all(item["id"] != blocker_id for item in after_done_list["items"])

    # Remove dependency endpoint also works cleanly on open edges
    assert (
        await client.delete(
            f"/api/v1/organizations/{org_id}/tasks/{parent_id}/dependencies/{dep_id}",
            headers=owner_headers,
        )
    ).status_code == 204

    # Parent detail shows subtask summary & comment edit/delete ownership
    comment_resp = await client.post(
        f"/api/v1/organizations/{org_id}/tasks/{parent_id}/comments",
        json={"body": "Initial engineering note"},
        headers=emp_headers,
    )
    assert comment_resp.status_code == 201
    comment_id = comment_resp.json()["id"]

    # Another user cannot edit emp's comment
    assert (
        await client.patch(
            f"/api/v1/organizations/{org_id}/tasks/{parent_id}/comments/{comment_id}",
            json={"body": "Hijacked"},
            headers=owner_headers,
        )
    ).status_code == 403

    # Author edits own comment successfully
    edited = await client.patch(
        f"/api/v1/organizations/{org_id}/tasks/{parent_id}/comments/{comment_id}",
        json={"body": "Updated engineering note"},
        headers=emp_headers,
    )
    assert edited.status_code == 200
    assert edited.json()["body"] == "Updated engineering note"

    # Author deletes own comment
    assert (
        await client.delete(
            f"/api/v1/organizations/{org_id}/tasks/{parent_id}/comments/{comment_id}",
            headers=emp_headers,
        )
    ).status_code == 204

    # Priority sort puts urgent before medium before low
    sorted_tasks = (
        await client.get(
            f"/api/v1/organizations/{org_id}/tasks?sort_by=priority&sort_dir=desc",
            headers=owner_headers,
        )
    ).json()["items"]
    priorities = [t["priority"] for t in sorted_tasks]
    assert priorities.index("urgent") < priorities.index("low")

    # Deadline notification sync is deduplicated on repeated calls
    sync1 = (
        await client.post(
            f"/api/v1/organizations/{org_id}/tasks/notifications/sync-deadlines",
            headers=emp_headers,
        )
    ).json()
    sync2 = (
        await client.post(
            f"/api/v1/organizations/{org_id}/tasks/notifications/sync-deadlines",
            headers=emp_headers,
        )
    ).json()
    assert sync1["notifications_created"] >= 1
    assert sync2["notifications_created"] == 0


async def test_cross_module_crm_deal_erp_sale_finance_visibility_and_isolation(
    client: AsyncClient,
) -> None:
    org = await register_and_create_org(
        client,
        email="exec@nbos.io",
        full_name="Executive Owner",
        org_name="Helios Enterprises",
        org_slug="helios-ent",
        enabled_modules=["tasks", "projects", "crm", "erp_core", "finance"],
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    owner_headers = org["headers"]  # type: ignore[assignment]

    emp_id, emp_headers = await _invite_member(
        client,
        org_id=org_id,
        owner_headers=owner_headers,
        email="pm@helios.io",
        full_name="Project Contributor",
        role_slug="employee",
    )

    # Create CRM Lead -> Convert -> Customer + Deal
    lead = (
        await client.post(
            f"/api/v1/organizations/{org_id}/crm/leads",
            json={
                "full_name": "Claire Vance",
                "email": "claire@vance.io",
                "company_name": "Vance Systems",
            },
            headers=owner_headers,
        )
    ).json()
    conv = (
        await client.post(
            f"/api/v1/organizations/{org_id}/crm/leads/{lead['id']}/convert",
            json={
                "create_deal": True,
                "deal_title": "Vance Platform Rollout",
                "deal_value": "15000.00",
            },
            headers=owner_headers,
        )
    ).json()
    cust_id = conv["erp_customer_id"]
    deal_id = conv["deal"]["id"]

    # Non-won deal cannot launch delivery project
    not_won = await client.post(
        f"/api/v1/organizations/{org_id}/crm/deals/{deal_id}/create-project",
        json={"priority": "high"},
        headers=owner_headers,
    )
    assert not_won.status_code == 422

    # Move deal to Closed Won
    pipeline = (
        await client.get(
            f"/api/v1/organizations/{org_id}/crm/pipeline", headers=owner_headers
        )
    ).json()
    won_stage = next(s for s in pipeline["stages"] if s["is_won"])
    await client.patch(
        f"/api/v1/organizations/{org_id}/crm/deals/{deal_id}",
        json={"stage_id": won_stage["id"]},
        headers=owner_headers,
    )

    # First launch returns 201 and links canonical customer & deal
    launch1 = await client.post(
        f"/api/v1/organizations/{org_id}/crm/deals/{deal_id}/create-project",
        json={"priority": "high"},
        headers=owner_headers,
    )
    assert launch1.status_code == 201, launch1.text
    proj_id = launch1.json()["id"]
    assert launch1.json()["customer_id"] == cust_id
    assert launch1.json()["source_deal_id"] == deal_id

    # Idempotent repeat returns 200 with SAME project id (zero duplicate created)
    launch2 = await client.post(
        f"/api/v1/organizations/{org_id}/crm/deals/{deal_id}/create-project",
        json={"priority": "low"},
        headers=owner_headers,
    )
    assert launch2.status_code == 200
    assert launch2.json()["id"] == proj_id

    # Deal detail exposes linked_project
    deal_detail = (
        await client.get(
            f"/api/v1/organizations/{org_id}/crm/deals/{deal_id}",
            headers=owner_headers,
        )
    ).json()
    assert deal_detail["linked_project"]["id"] == proj_id

    # Create ERP Sale + Invoice from Sale, and associate Project with ERP Sale
    sale = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/sales",
            json={
                "customer_id": cust_id,
                "quantity": "1.000",
                "unit_price": "15000.00",
                "sale_date": str(date.today()),
                "status": "confirmed",
            },
            headers=owner_headers,
        )
    ).json()
    sale_id = sale["id"]
    await client.post(
        f"/api/v1/organizations/{org_id}/erp/sales/{sale_id}/create-invoice",
        headers=owner_headers,
    )

    await client.patch(
        f"/api/v1/organizations/{org_id}/projects/{proj_id}",
        json={"erp_sale_id": sale_id},
        headers=owner_headers,
    )
    await client.post(
        f"/api/v1/organizations/{org_id}/projects/{proj_id}/members",
        json={"user_id": emp_id, "project_role": "contributor"},
        headers=owner_headers,
    )

    # Customer 360 and ERP Sale Detail show linked project
    cust360 = (
        await client.get(
            f"/api/v1/organizations/{org_id}/erp/customers/{cust_id}",
            headers=owner_headers,
        )
    ).json()
    assert any(p["id"] == proj_id for p in cust360["projects"])

    sale_detail = (
        await client.get(
            f"/api/v1/organizations/{org_id}/erp/sales/{sale_id}",
            headers=owner_headers,
        )
    ).json()
    assert any(p["id"] == proj_id for p in sale_detail["linked_projects"])

    # Owner (finance.read) sees financial_context; Employee without finance.read gets None
    owner_proj = (
        await client.get(
            f"/api/v1/organizations/{org_id}/projects/{proj_id}",
            headers=owner_headers,
        )
    ).json()
    assert owner_proj["financial_context"] is not None
    assert owner_proj["financial_context"]["total_invoiced"] == "15000.00"
    assert len(owner_proj["financial_context"]["invoices"]) == 1

    emp_proj = (
        await client.get(
            f"/api/v1/organizations/{org_id}/projects/{proj_id}",
            headers=emp_headers,
        )
    ).json()
    assert emp_proj["financial_context"] is None

    # Cross-tenant isolation check
    org_b = await register_and_create_org(
        client,
        email="other-tenant@nbos.io",
        full_name="Other Tenant",
        org_name="Other Org",
        org_slug="other-org-p5",
    )
    assert (
        await client.get(
            f"/api/v1/organizations/{org_id}/projects/summary",
            headers=org_b["headers"],  # type: ignore[arg-type]
        )
    ).status_code == 403
    assert (
        await client.post(
            f"/api/v1/organizations/{org_id}/crm/deals/{deal_id}/create-project",
            json={},
            headers=org_b["headers"],  # type: ignore[arg-type]
        )
    ).status_code == 403
