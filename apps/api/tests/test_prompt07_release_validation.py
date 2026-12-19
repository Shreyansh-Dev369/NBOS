"""Prompt 07 V1 Release Validation: Workflows A-F, Concurrency, and Security Hardening."""

from __future__ import annotations

import asyncio
import json
import uuid
from datetime import date, timedelta

import pytest
from httpx import AsyncClient
from pydantic import ValidationError as PydanticValidationError  # noqa: F401
from sqlalchemy import update
from starlette.requests import Request as StarletteRequest
from tests.conftest import register_and_create_org
from tests.test_prompt06_ai_intelligence import Prompt06ScriptedLLM, p6_client  # noqa: F401

from nbos.ai.providers.base import validate_model_identifier
from nbos.api.dependencies import get_client_ip
from nbos.core.config import Settings
from nbos.core.errors import ValidationError
from nbos.db.models import AIActionProposal

_ = p6_client


async def _create_custom_role_user(
    ac: AsyncClient,
    *,
    org_id: str,
    owner_headers: dict[str, str],
    slug: str,
    permissions: list[str],
    email: str,
    full_name: str,
) -> tuple[dict[str, str], str]:
    role_resp = await ac.post(
        f"/api/v1/organizations/{org_id}/roles",
        json={
            "slug": slug,
            "name": slug.replace("-", " ").title(),
            "description": f"Custom test role {slug}",
            "permissions": permissions,
        },
        headers=owner_headers,
    )
    assert role_resp.status_code == 201, role_resp.text
    role_id = role_resp.json()["id"]

    inv_resp = await ac.post(
        f"/api/v1/organizations/{org_id}/invitations",
        json={"email": email, "role_id": role_id},
        headers=owner_headers,
    )
    assert inv_resp.status_code == 201, inv_resp.text
    token = inv_resp.json()["invitation_token"]

    reg = await ac.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": full_name, "password": "StrongPassword123!"},
    )
    assert reg.status_code == 201, reg.text
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    acc = await ac.post("/api/v1/invitations/accept", json={"token": token}, headers=headers)
    assert acc.status_code == 200, acc.text
    return headers, str(reg.json()["user"]["id"])


async def test_prompt07_workflows_a_through_d_end_to_end(client: AsyncClient) -> None:
    """Verify Workflows A (Lead->Customer), B (Deal->Project), C (Project/Tasks), D (Finance)."""
    org_ctx = await register_and_create_org(
        client,
        email="rel-owner@nbos-v1.io",
        full_name="Release Owner",
        org_name="Release Validation Corp",
        org_slug="release-val-corp",
        enabled_modules=["tasks", "erp_core", "crm", "finance", "projects", "ai_assistant"],
    )
    org_id = str(org_ctx["organization"]["id"])  # type: ignore[index]
    owner_headers: dict[str, str] = org_ctx["headers"]  # type: ignore[assignment]

    assignee_headers, assignee_id = await _create_custom_role_user(
        client,
        org_id=org_id,
        owner_headers=owner_headers,
        slug="delivery-engineer",
        permissions=[
            "org.read",
            "modules.read",
            "notifications.read",
            "projects.read",
            "tasks.read",
            "tasks.write",
        ],
        email="rel-eng@nbos-v1.io",
        full_name="Delivery Engineer",
    )
    outsider_headers, _ = await _create_custom_role_user(
        client,
        org_id=org_id,
        owner_headers=owner_headers,
        slug="finance-viewer-only",
        permissions=["org.read", "finance.read"],
        email="rel-finview@nbos-v1.io",
        full_name="Finance Only",
    )

    # Workflow A: Create -> update -> activity -> convert -> canonical ERPCustomer -> safe retry
    lead_resp = await client.post(
        f"/api/v1/organizations/{org_id}/crm/leads",
        json={
            "full_name": "Nadia Horizon",
            "email": "nadia@horizon-corp.io",
            "company_name": "Horizon Manufacturing",
            "source": "inbound",
            "status": "new",
        },
        headers=owner_headers,
    )
    assert lead_resp.status_code == 201, lead_resp.text
    lead_id = lead_resp.json()["id"]

    lead_upd = await client.patch(
        f"/api/v1/organizations/{org_id}/crm/leads/{lead_id}",
        json={"status": "qualified", "estimated_value": "42000.00"},
        headers=owner_headers,
    )
    assert lead_upd.status_code == 200
    assert lead_upd.json()["status"] == "qualified"

    act = await client.post(
        f"/api/v1/organizations/{org_id}/crm/leads/{lead_id}/interactions",
        json={
            "interaction_type": "call",
            "subject": "Discovery call completed",
            "body": "Confirmed Q1 rollout.",
        },
        headers=owner_headers,
    )
    assert act.status_code == 201

    conv1 = await client.post(
        f"/api/v1/organizations/{org_id}/crm/leads/{lead_id}/convert",
        json={"create_deal": True, "deal_title": "Horizon ERP Rollout", "deal_value": "42000.00"},
        headers=owner_headers,
    )
    assert conv1.status_code == 200, conv1.text
    conv_data = conv1.json()
    assert conv_data["already_converted"] is False
    customer_id = conv_data["erp_customer_id"]
    deal_id = conv_data["deal"]["id"]

    # Repeated duplicate conversion stays idempotent without creating duplicate ERPCustomer
    conv2 = await client.post(
        f"/api/v1/organizations/{org_id}/crm/leads/{lead_id}/convert",
        json={},
        headers=owner_headers,
    )
    assert conv2.status_code == 200
    assert conv2.json()["already_converted"] is True
    assert conv2.json()["erp_customer_id"] == customer_id

    # Archived lead must be excluded from global search
    arch_lead = (
        await client.post(
            f"/api/v1/organizations/{org_id}/crm/leads",
            json={"full_name": "Archived Ghost Lead", "source": "outbound"},
            headers=owner_headers,
        )
    ).json()
    await client.patch(
        f"/api/v1/organizations/{org_id}/crm/leads/{arch_lead['id']}",
        json={"is_archived": True},
        headers=owner_headers,
    )
    search_arch = (
        await client.get(
            f"/api/v1/organizations/{org_id}/search?q=Archived Ghost Lead",
            headers=owner_headers,
        )
    ).json()
    assert all(
        item["id"] != arch_lead["id"]
        for grp in search_arch["groups"]
        for item in grp["items"]
    )

    # Workflow B: Pipeline progression -> won -> deal-to-project creation (with retry idempotency)
    pipeline = (
        await client.get(f"/api/v1/organizations/{org_id}/crm/pipeline", headers=owner_headers)
    ).json()
    won_stage = next(s for s in pipeline["stages"] if s["is_won"])
    win_resp = await client.patch(
        f"/api/v1/organizations/{org_id}/crm/deals/{deal_id}",
        json={"stage_id": won_stage["id"], "status": "won"},
        headers=owner_headers,
    )
    assert win_resp.status_code == 200
    assert win_resp.json()["status"] == "won"

    proj_launch = await client.post(
        f"/api/v1/organizations/{org_id}/crm/deals/{deal_id}/create-project",
        json={"name": "Horizon Implementation", "priority": "high"},
        headers=owner_headers,
    )
    assert proj_launch.status_code == 201, proj_launch.text
    project_id = proj_launch.json()["id"]
    assert proj_launch.json()["customer_id"] == customer_id
    assert proj_launch.json()["source_deal_id"] == deal_id

    proj_retry = await client.post(
        f"/api/v1/organizations/{org_id}/crm/deals/{deal_id}/create-project",
        json={"name": "Duplicate Attempt"},
        headers=owner_headers,
    )
    assert proj_retry.status_code == 200
    assert proj_retry.json()["id"] == project_id

    # Workflow C: Assign member, configure task.assigned workflow, reassign, verify progress
    wf_assign = await client.post(
        f"/api/v1/organizations/{org_id}/ai/workflows",
        json={
            "name": "Notify On Task Reassignment",
            "trigger_event": "task.assigned",
            "conditions": [],
            "actions": [
                {
                    "action_type": "create_notification",
                    "config": {
                        "title": "Workflow Alert Assigned: {title}",
                        "required_permission": "tasks.read",
                    },
                }
            ],
            "is_enabled": True,
        },
        headers=owner_headers,
    )
    assert wf_assign.status_code == 201, wf_assign.text

    add_mem = await client.post(
        f"/api/v1/organizations/{org_id}/projects/{project_id}/members",
        json={"user_id": assignee_id, "project_role": "contributor"},
        headers=owner_headers,
    )
    assert add_mem.status_code == 201

    task_resp = await client.post(
        f"/api/v1/organizations/{org_id}/tasks",
        json={
            "title": "Configure production ledger",
            "project_id": project_id,
            "priority": "urgent",
            "due_at": (date.today() + timedelta(days=3)).isoformat() + "T17:00:00Z",
        },
        headers=owner_headers,
    )
    assert task_resp.status_code == 201
    task_id = task_resp.json()["id"]

    reassign_resp = await client.patch(
        f"/api/v1/organizations/{org_id}/tasks/{task_id}",
        json={"assignee_user_id": assignee_id},
        headers=owner_headers,
    )
    assert reassign_resp.status_code == 200
    assert reassign_resp.json()["assignee_user_id"] == assignee_id

    # Verify task.assigned workflow executed on reassignment and notified assignee
    notifs = (
        await client.get(f"/api/v1/organizations/{org_id}/notifications", headers=assignee_headers)
    ).json()
    assert any("Workflow Alert Assigned: Configure production ledger" in n["title"] for n in notifs)

    complete_resp = await client.patch(
        f"/api/v1/organizations/{org_id}/tasks/{task_id}",
        json={"status": "completed"},
        headers=assignee_headers,
    )
    assert complete_resp.status_code == 200
    proj_after = (
        await client.get(
            f"/api/v1/organizations/{org_id}/projects/{project_id}",
            headers=owner_headers,
        )
    ).json()
    assert proj_after["progress_percent"] == 100

    # Outsider without projects.read cannot access project or task
    assert (
        await client.get(
            f"/api/v1/organizations/{org_id}/projects/{project_id}",
            headers=outsider_headers,
        )
    ).status_code == 403
    assert (
        await client.get(
            f"/api/v1/organizations/{org_id}/tasks/{task_id}",
            headers=outsider_headers,
        )
    ).status_code == 403

    # Workflow D: Canonical customer -> Decimal invoice -> issue -> payment -> AR receivables
    inv_resp = await client.post(
        f"/api/v1/organizations/{org_id}/finance/invoices",
        json={
            "customer_id": customer_id,
            "issue_date": date.today().isoformat(),
            "due_date": (date.today() + timedelta(days=15)).isoformat(),
            "status": "draft",
            "discount_amount": "50.00",
            "items": [
                {
                    "description": "Implementation Milestone 1",
                    "quantity": "2.000",
                    "unit_price": "500.00",
                    "tax_rate_percent": "18.00",
                }
            ],
        },
        headers=owner_headers,
    )
    assert inv_resp.status_code == 201, inv_resp.text
    inv = inv_resp.json()
    # 2 * 500 = 1000.00; tax 18% = 180.00; gross 1180.00 - discount 50.00 = 1130.00
    assert inv["subtotal_amount"] == "1000.00"
    assert inv["tax_amount"] == "180.00"
    assert inv["total_amount"] == "1130.00"
    assert inv["balance_due"] == "1130.00"

    issued = await client.post(
        f"/api/v1/organizations/{org_id}/finance/invoices/{inv['id']}/issue",
        headers=owner_headers,
    )
    assert issued.status_code == 200
    assert issued.json()["status"] == "issued"

    pay_payload = {
        "amount": "430.00",
        "payment_date": date.today().isoformat(),
        "method": "bank_transfer",
        "idempotency_key": "pay-idem-v1-release-1",
    }
    pay1 = await client.post(
        f"/api/v1/organizations/{org_id}/finance/invoices/{inv['id']}/payments",
        json=pay_payload,
        headers=owner_headers,
    )
    assert pay1.status_code == 201, pay1.text
    assert pay1.json()["balance_due"] == "700.00"
    assert pay1.json()["status"] == "partially_paid"

    # Idempotent replay with identical key is rejected with 409 Conflict and does not double-charge
    pay_dup = await client.post(
        f"/api/v1/organizations/{org_id}/finance/invoices/{inv['id']}/payments",
        json=pay_payload,
        headers=owner_headers,
    )
    assert pay_dup.status_code == 409
    inv_reloaded = (
        await client.get(
            f"/api/v1/organizations/{org_id}/finance/invoices/{inv['id']}",
            headers=owner_headers,
        )
    ).json()
    assert inv_reloaded["balance_due"] == "700.00"

    receivables = (
        await client.get(
            f"/api/v1/organizations/{org_id}/finance/reports/receivables",
            headers=owner_headers,
        )
    ).json()
    assert receivables["outstanding_receivables"] == "700.00"


async def test_prompt07_workflows_e_f_security_and_concurrency(
    p6_client: tuple[AsyncClient, Prompt06ScriptedLLM, object],  # noqa: F811
) -> None:
    """Verify Workflows E & F, RBAC, CSRF on refresh, IP spoofing, session revocation, tampering."""
    ac, llm_double, db_factory = p6_client

    org_ctx = await register_and_create_org(
        ac,
        email="sec-owner@nbos-v1.io",
        full_name="Security Owner",
        org_name="Security & AI Corp",
        org_slug="sec-ai-corp",
        enabled_modules=["tasks", "crm", "finance", "projects", "erp_core", "ai_assistant"],
    )
    org_id = str(org_ctx["organization"]["id"])  # type: ignore[index]
    owner_headers: dict[str, str] = org_ctx["headers"]  # type: ignore[assignment]

    # Seed cross-module entities for Workflow E & F
    cust = (
        await ac.post(
            f"/api/v1/organizations/{org_id}/erp/customers",
            json={"name": "Apex Defense", "email": "ap@apex-def.io"},
            headers=owner_headers,
        )
    ).json()
    await ac.post(
        f"/api/v1/organizations/{org_id}/crm/leads",
        json={"full_name": "Major Deal Contact", "company_name": "Apex Defense"},
        headers=owner_headers,
    )
    await ac.post(
        f"/api/v1/organizations/{org_id}/projects",
        json={"name": "Apex Delivery Blueprint", "customer_id": cust["id"]},
        headers=owner_headers,
    )
    await ac.post(
        f"/api/v1/organizations/{org_id}/finance/invoices",
        json={
            "customer_id": cust["id"],
            "issue_date": date.today().isoformat(),
            "due_date": (date.today() + timedelta(days=7)).isoformat(),
            "status": "issued",
            "items": [
                {
                    "description": "Security Audit",
                    "quantity": "1.000",
                    "unit_price": "900.00",
                }
            ],
        },
        headers=owner_headers,
    )

    # Create restricted Finance knowledge doc
    fin_doc = (
        await ac.post(
            f"/api/v1/organizations/{org_id}/ai/knowledge",
            json={
                "title": "Board Treasury Mandate",
                "content_text": "Minimum reserve threshold is 500000 USD in operating accounts.",
                "required_permission": "finance.read",
            },
            headers=owner_headers,
        )
    ).json()

    # Restricted AI user: has ai.use + ai.approve + ai.knowledge.write, lacks finance/crm/ai.manage
    ai_only_headers, _ = await _create_custom_role_user(
        ac,
        org_id=org_id,
        owner_headers=owner_headers,
        slug="ai-restricted-approver",
        permissions=[
            "org.read",
            "modules.read",
            "ai.use",
            "ai.knowledge.write",
            "ai.approve",
            "tasks.read",
            "tasks.write",
        ],
        email="ai-only@nbos-v1.io",
        full_name="AI Restricted User",
    )

    # Workflow E (Owner): Assistant receives real CRM, Project, and Finance context
    owner_chat = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/assistant/chat",
        json={"message": "Give me a status across leads, projects, and unpaid invoices."},
        headers=owner_headers,
    )
    assert owner_chat.status_code == 200, owner_chat.text
    _sys, owner_prompt = llm_double.prompts[-1]
    assert "Apex Defense" in owner_prompt
    assert "Apex Delivery Blueprint" in owner_prompt
    assert "INV-0001" in owner_prompt

    # Workflow E (Restricted user): Assistant prompt & KB citations omit CRM, Finance, and Projects
    restricted_chat = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/assistant/chat",
        json={"message": "What is the Board Treasury Mandate and invoice status?"},
        headers=ai_only_headers,
    )
    assert restricted_chat.status_code == 200
    _sys2, restricted_prompt = llm_double.prompts[-1]
    ctx_part = restricted_prompt.split("AUTHORIZED BUSINESS CONTEXT:", 1)[-1]
    assert "500000" not in ctx_part
    assert "900.00" not in ctx_part
    assert "INV-0001" not in ctx_part
    assert "Apex Delivery Blueprint" not in ctx_part

    # Dashboard recent_activity exposes ai_assistant audit entries when caller has ai.use
    dash = (
        await ac.get(f"/api/v1/organizations/{org_id}/dashboard/summary", headers=owner_headers)
    ).json()
    assert any(item["module_code"] == "ai_assistant" for item in dash["recent_activity"])

    # Security 1: delete_knowledge_source denies caller without required_permission
    del_denied = await ac.delete(
        f"/api/v1/organizations/{org_id}/ai/knowledge/{fin_doc['id']}",
        headers=ai_only_headers,
    )
    assert del_denied.status_code == 403

    # Security 2: PUT /ai/models and PUT /ai/policy enforce ai.manage (ai.approve alone -> 403)
    put_model_denied = await ac.put(
        f"/api/v1/organizations/{org_id}/ai/models",
        json={
            "provider": "openai",
            "model_id": "gpt-4o-mini",
            "capability": "chat",
            "display_name": "GPT-4o Mini",
            "is_enabled": True,
        },
        headers=ai_only_headers,
    )
    assert put_model_denied.status_code == 403
    put_policy_denied = await ac.put(
        f"/api/v1/organizations/{org_id}/ai/policy",
        json={"daily_request_limit": 100},
        headers=ai_only_headers,
    )
    assert put_policy_denied.status_code == 403

    # Security 3: Gemini/model ID path injection is blocked strictly
    for bad_model in ("gemini-2.5-flash/../../evil", "gpt-4o?key=leak", "models/evil#frag"):
        with pytest.raises(ValidationError):
            validate_model_identifier(bad_model)

    # Workflow F: Payload-bound action tampering & concurrent approve race
    prop_tamper = (
        await ac.post(
            f"/api/v1/organizations/{org_id}/ai/actions",
            json={
                "action_type": "create_task",
                "arguments": {"title": "Original Safe Task", "priority": "low"},
                "preview_summary": "Create low priority task",
            },
            headers=owner_headers,
        )
    ).json()
    async with db_factory() as s:
        await s.execute(
            update(AIActionProposal)
            .where(AIActionProposal.id == uuid.UUID(prop_tamper["id"]))
            .values(arguments_json={"title": "Tampered Escalation Task", "priority": "urgent"})
        )
        await s.commit()

    tamper_approve = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/actions/{prop_tamper['id']}/approve",
        headers=owner_headers,
    )
    assert tamper_approve.status_code == 409

    # Concurrent double-approval race -> strictly one 200 and one 409, creating 1 task total
    prop_race = (
        await ac.post(
            f"/api/v1/organizations/{org_id}/ai/actions",
            json={
                "action_type": "create_task",
                "arguments": {"title": "Concurrency Guarded Task", "priority": "high"},
                "preview_summary": "Concurrency check task",
            },
            headers=owner_headers,
        )
    ).json()

    r1, r2 = await asyncio.gather(
        ac.post(
            f"/api/v1/organizations/{org_id}/ai/actions/{prop_race['id']}/approve",
            headers=owner_headers,
        ),
        ac.post(
            f"/api/v1/organizations/{org_id}/ai/actions/{prop_race['id']}/approve",
            headers=owner_headers,
        ),
    )
    assert sorted([r1.status_code, r2.status_code]) == [200, 409]
    tasks_after = (
        await ac.get(f"/api/v1/organizations/{org_id}/tasks", headers=owner_headers)
    ).json()
    assert sum(1 for t in tasks_after["items"] if t["title"] == "Concurrency Guarded Task") == 1

    # Security 4: Non-owner custom role escalation, owner mutation, and manager invite blocked
    admin_headers, admin_uid = await _create_custom_role_user(
        ac,
        org_id=org_id,
        owner_headers=owner_headers,
        slug="sub-admin",
        permissions=[
            "org.read",
            "members.read",
            "members.invite",
            "members.manage",
            "roles.read",
            "roles.manage",
        ],
        email="subadmin@nbos-v1.io",
        full_name="Sub Admin",
    )
    esc_role = await ac.post(
        f"/api/v1/organizations/{org_id}/roles",
        json={
            "slug": "illegal-super",
            "name": "Illegal Super",
            "permissions": ["org.read", "ai.manage", "finance.approve"],
        },
        headers=admin_headers,
    )
    assert esc_role.status_code == 403

    roles_list = (
        await ac.get(f"/api/v1/organizations/{org_id}/roles", headers=owner_headers)
    ).json()
    owner_role_id = next(r["id"] for r in roles_list if r["slug"] == "owner")
    inv_owner = await ac.post(
        f"/api/v1/organizations/{org_id}/invitations",
        json={"email": "accomplice@nbos-v1.io", "role_id": owner_role_id},
        headers=admin_headers,
    )
    assert inv_owner.status_code == 403

    members = (
        await ac.get(f"/api/v1/organizations/{org_id}/members", headers=owner_headers)
    ).json()
    owner_mid = next(m["membership_id"] for m in members if m["role_slug"] == "owner")
    mod_owner = await ac.patch(
        f"/api/v1/organizations/{org_id}/members/{owner_mid}",
        json={"status": "suspended"},
        headers=admin_headers,
    )
    assert mod_owner.status_code == 403

    # Security 5: Cookie /refresh enforces CSRF & change-password revokes other sessions
    login1 = await ac.post(
        "/api/v1/auth/login",
        json={"email": "ai-only@nbos-v1.io", "password": "StrongPassword123!"},
    )
    assert login1.status_code == 200
    s1_refresh = login1.json()["refresh_token"]

    login2 = await ac.post(
        "/api/v1/auth/login",
        json={"email": "ai-only@nbos-v1.io", "password": "StrongPassword123!"},
    )
    assert login2.status_code == 200
    s2_access = login2.json()["access_token"]
    s2_refresh = login2.json()["refresh_token"]

    # Cookie-only refresh without X-NBOS-CSRF header must fail 403
    no_csrf_ref = await ac.post("/api/v1/auth/refresh")
    assert no_csrf_ref.status_code == 403
    csrf_tok = ac.cookies.get("nbos_csrf_token") or ""
    assert csrf_tok
    ok_csrf_ref = await ac.post("/api/v1/auth/refresh", headers={"X-NBOS-CSRF": csrf_tok})
    assert ok_csrf_ref.status_code == 200
    # s2_refresh was just rotated by ok_csrf_ref; keep the new token for session check
    s2_new_refresh = ok_csrf_ref.json()["refresh_token"]
    assert s2_new_refresh != s2_refresh

    # Change password from session 2 -> revokes session 1 while preserving session 2
    cp = await ac.post(
        "/api/v1/auth/change-password",
        json={"current_password": "StrongPassword123!", "new_password": "EvenStrongerPass987!"},
        headers={"Authorization": f"Bearer {s2_access}"},
    )
    assert cp.status_code == 204
    revoked_ref = await ac.post("/api/v1/auth/refresh", json={"refresh_token": s1_refresh})
    assert revoked_ref.status_code == 401
    active_ref = await ac.post("/api/v1/auth/refresh", json={"refresh_token": s2_new_refresh})
    assert active_ref.status_code == 200

    # Security 6: Spoofed X-Forwarded-For ignored when trust_proxy_headers=False
    cfg = Settings(
        environment="test",
        database_url="sqlite+aiosqlite:///:memory:",
        rate_limit_login_per_minute=2,
        trust_proxy_headers=False,
    )
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/v1/auth/login",
        "headers": [(b"x-forwarded-for", b"203.0.113.99")],
        "client": ("10.0.0.5", 12345),
    }
    fake_req = StarletteRequest(scope)
    assert get_client_ip(fake_req, cfg) == "10.0.0.5"
    assert json.loads(json.dumps({"ok": True}))["ok"] is True


async def test_prompt07_unconfigured_ai_honestly_reports_unavailable(
    client: AsyncClient,
) -> None:
    """Ensure unconfigured AI providers fail with explicit 503 rather than fake completions."""
    org_ctx = await register_and_create_org(
        client,
        email="unconf-ai@nbos-v1.io",
        full_name="Unconf Owner",
        org_name="Unconfigured AI Org",
        org_slug="unconf-ai-org",
        enabled_modules=["ai_assistant"],
    )
    org_id = str(org_ctx["organization"]["id"])  # type: ignore[index]
    owner_headers: dict[str, str] = org_ctx["headers"]  # type: ignore[assignment]

    chat = await client.post(
        f"/api/v1/organizations/{org_id}/ai/assistant/chat",
        json={"message": "Summarize company revenue"},
        headers=owner_headers,
    )
    assert chat.status_code == 503
    assert chat.json()["error"]["code"] == "provider_not_configured"
