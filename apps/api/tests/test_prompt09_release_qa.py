"""Prompt 09 regression tests covering every security, integrity, RBAC, and audit fix."""

from __future__ import annotations

import uuid
from typing import Any

import mcp.types as mcp_types
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from tests.conftest import register_and_create_org
from tests.test_prompt06_ai_intelligence import p6_client  # noqa: F401

from nbos.ai.mcp_client import _invoke_session_tool
from nbos.ai.security import validate_outbound_url
from nbos.core.errors import ValidationError
from nbos.db.models import AuditEvent, CRMInteraction
from nbos.services.audit_service import record_audit_event

_ = p6_client


async def _invite_with_custom_role(
    client: AsyncClient,
    *,
    org_id: str,
    owner_headers: dict[str, str],
    email: str,
    full_name: str,
    slug: str,
    permissions: list[str],
) -> tuple[str, dict[str, str]]:
    role_resp = await client.post(
        f"/api/v1/organizations/{org_id}/roles",
        json={
            "slug": slug,
            "name": slug.replace("-", " ").title(),
            "description": "Custom Prompt 09 test role",
            "permissions": permissions,
        },
        headers=owner_headers,
    )
    assert role_resp.status_code == 201, role_resp.text
    role_id = role_resp.json()["id"]

    inv = await client.post(
        f"/api/v1/organizations/{org_id}/invitations",
        json={"email": email, "role_id": role_id},
        headers=owner_headers,
    )
    assert inv.status_code == 201, inv.text
    inv_token = inv.json()["invitation_token"]

    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": full_name, "password": "StrongPassword123!"},
    )
    assert reg.status_code == 201, reg.text
    user_id = reg.json()["user"]["id"]
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    acc = await client.post(
        "/api/v1/invitations/accept", json={"token": inv_token}, headers=headers
    )
    assert acc.status_code == 200, acc.text
    return user_id, headers


async def test_prompt09_finance_idor_csv_injection_sale_locks_and_audit(
    client: AsyncClient,
) -> None:
    org_a = await register_and_create_org(
        client,
        email="fin-a@nbos-p9.io",
        full_name="Org A Owner",
        org_name="Finance A Corp",
        org_slug="fin-a-corp",
        enabled_modules=["tasks", "crm", "erp_core", "finance", "projects", "ai_assistant"],
    )
    org_a_id = org_a["organization"]["id"]  # type: ignore[index]
    a_headers = org_a["headers"]

    org_b = await register_and_create_org(
        client,
        email="fin-b@nbos-p9.io",
        full_name="Org B Owner",
        org_name="Finance B Corp",
        org_slug="fin-b-corp",
        enabled_modules=["tasks", "crm", "erp_core", "finance", "projects", "ai_assistant"],
    )
    org_b_id = org_b["organization"]["id"]  # type: ignore[index]
    b_headers = org_b["headers"]

    # Create ERP customers and sales in Org A and Org B
    cust_a = (
        await client.post(
            f"/api/v1/organizations/{org_a_id}/erp/customers",
            json={"name": "Alpha Customer", "email": "alpha@cust.io"},
            headers=a_headers,  # type: ignore[arg-type]
        )
    ).json()
    cust_a2 = (
        await client.post(
            f"/api/v1/organizations/{org_a_id}/erp/customers",
            json={"name": "Beta Customer", "email": "beta@cust.io"},
            headers=a_headers,  # type: ignore[arg-type]
        )
    ).json()
    cust_b = (
        await client.post(
            f"/api/v1/organizations/{org_b_id}/erp/customers",
            json={"name": "Foreign Customer", "email": "foreign@cust.io"},
            headers=b_headers,  # type: ignore[arg-type]
        )
    ).json()

    sale_b = (
        await client.post(
            f"/api/v1/organizations/{org_b_id}/erp/sales",
            json={
                "customer_id": cust_b["id"],
                "quantity": "1.000",
                "unit_price": "100.00",
                "sale_date": "2026-12-10",
                "status": "confirmed",
            },
            headers=b_headers,  # type: ignore[arg-type]
        )
    ).json()

    # Cross-tenant erp_sale_id IDOR in finance transaction must be rejected with 422
    idor_tx = await client.post(
        f"/api/v1/organizations/{org_a_id}/finance/transactions",
        json={
            "kind": "income",
            "amount": "100.00",
            "currency": "USD",
            "transaction_date": "2026-12-10",
            "description": "IDOR probe",
            "erp_sale_id": sale_b["id"],
        },
        headers=a_headers,  # type: ignore[arg-type]
    )
    assert idor_tx.status_code == 422

    # Finance category creation generates audit log
    cat_resp = await client.post(
        f"/api/v1/organizations/{org_a_id}/finance/categories",
        json={"name": "Software Subscriptions", "kind": "expense"},
        headers=a_headers,  # type: ignore[arg-type]
    )
    assert cat_resp.status_code == 201
    audits = (
        await client.get(
            f"/api/v1/organizations/{org_a_id}/audit-events?action=finance.category.create",
            headers=a_headers,  # type: ignore[arg-type]
        )
    ).json()
    assert audits["total"] == 1

    # Sale-to-invoice validation & double-invoicing prevention
    sale_a = (
        await client.post(
            f"/api/v1/organizations/{org_a_id}/erp/sales",
            json={
                "customer_id": cust_a["id"],
                "quantity": "2.000",
                "unit_price": "500.00",
                "sale_date": "2026-12-10",
                "status": "confirmed",
            },
            headers=a_headers,  # type: ignore[arg-type]
        )
    ).json()
    wrong_cust_inv = await client.post(
        f"/api/v1/organizations/{org_a_id}/finance/invoices",
        json={
            "customer_id": cust_a2["id"],
            "erp_sale_id": sale_a["id"],
            "issue_date": "2026-12-10",
            "due_date": "2026-12-31",
            "status": "issued",
            "items": [{"description": "Mismatch", "quantity": "1", "unit_price": "100.00"}],
        },
        headers=a_headers,  # type: ignore[arg-type]
    )
    assert wrong_cust_inv.status_code == 422

    first_inv = await client.post(
        f"/api/v1/organizations/{org_a_id}/erp/sales/{sale_a['id']}/create-invoice",
        headers=a_headers,  # type: ignore[arg-type]
    )
    assert first_inv.status_code == 201
    dup_inv = await client.post(
        f"/api/v1/organizations/{org_a_id}/finance/invoices",
        json={
            "customer_id": cust_a["id"],
            "erp_sale_id": sale_a["id"],
            "issue_date": "2026-12-10",
            "due_date": "2026-12-31",
            "status": "issued",
            "items": [{"description": "Duplicate", "quantity": "1", "unit_price": "100.00"}],
        },
        headers=a_headers,  # type: ignore[arg-type]
    )
    assert dup_inv.status_code == 409

    # Draft invoice cannot be voided
    draft_inv = (
        await client.post(
            f"/api/v1/organizations/{org_a_id}/finance/invoices",
            json={
                "customer_id": cust_a["id"],
                "issue_date": "2026-12-10",
                "due_date": "2026-12-31",
                "status": "draft",
                "items": [{"description": "Draft item", "quantity": "1", "unit_price": "50.00"}],
            },
            headers=a_headers,  # type: ignore[arg-type]
        )
    ).json()
    void_draft = await client.post(
        f"/api/v1/organizations/{org_a_id}/finance/invoices/{draft_inv['id']}/void",
        json={"reason": "Testing draft guard"},
        headers=a_headers,  # type: ignore[arg-type]
    )
    assert void_draft.status_code == 409

    # CSV export neutralizes formula injection prefixes
    await client.post(
        f"/api/v1/organizations/{org_a_id}/finance/transactions",
        json={
            "kind": "expense",
            "amount": "25.00",
            "currency": "USD",
            "transaction_date": "2026-12-11",
            "description": "=CMD|'/C calc'!A0",
        },
        headers=a_headers,  # type: ignore[arg-type]
    )
    csv_resp = await client.get(
        f"/api/v1/organizations/{org_a_id}/finance/export/transactions.csv",
        headers=a_headers,  # type: ignore[arg-type]
    )
    assert csv_resp.status_code == 200
    assert "'=CMD|'/C calc'!A0" in csv_resp.text


async def test_prompt09_crm_erp_projects_tasks_rbac_and_integrity(client: AsyncClient) -> None:
    org = await register_and_create_org(
        client,
        email="ops-owner@nbos-p9.io",
        full_name="Ops Owner",
        org_name="Ops Guard Corp",
        org_slug="ops-guard-corp",
        enabled_modules=["tasks", "crm", "erp_core", "finance", "projects", "ai_assistant"],
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    owner_headers = org["headers"]

    # Create restricted roles cleanly
    _, crm_no_task_write = await _invite_with_custom_role(
        client,
        org_id=org_id,
        owner_headers=owner_headers,  # type: ignore[arg-type]
        email="crm-only@nbos-p9.io",
        full_name="CRM No Tasks Write",
        slug="crm-only-writer",
        permissions=["org.read", "crm.read", "crm.write", "tasks.read", "projects.read"],
    )
    _, fin_no_erp_read = await _invite_with_custom_role(
        client,
        org_id=org_id,
        owner_headers=owner_headers,  # type: ignore[arg-type]
        email="fin-only@nbos-p9.io",
        full_name="Finance Only",
        slug="fin-only-writer",
        permissions=["org.read", "finance.read", "finance.write"],
    )

    # Lead + PATCH nullable field clearing
    lead = (
        await client.post(
            f"/api/v1/organizations/{org_id}/crm/leads",
            json={"full_name": "Nullable Lead", "owner_user_id": org["user"]["id"]},  # type: ignore[index]
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    assert lead["owner_user_id"] is not None
    cleared_lead = (
        await client.patch(
            f"/api/v1/organizations/{org_id}/crm/leads/{lead['id']}",
            json={"owner_user_id": None},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    assert cleared_lead["owner_user_id"] is None

    # CRM follow-up task creation requires tasks.write
    denied_fu = await client.post(
        f"/api/v1/organizations/{org_id}/crm/lead/{lead['id']}/tasks",
        json={"title": "Blocked follow-up"},
        headers=crm_no_task_write,
    )
    assert denied_fu.status_code == 403

    # Deadline sync endpoints reject read-only users
    assert (
        await client.post(
            f"/api/v1/organizations/{org_id}/tasks/notifications/sync-deadlines",
            headers=crm_no_task_write,
        )
    ).status_code == 403
    assert (
        await client.post(
            f"/api/v1/organizations/{org_id}/projects/notifications/sync-deadlines",
            headers=crm_no_task_write,
        )
    ).status_code == 403

    # ERP sale-to-invoice requires erp_core.read & recorded purchases cannot cancel
    vendor = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/vendors",
            json={"name": "Hardware Supplier", "email": "sup@nbos.io"},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    cust = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/customers",
            json={"name": "ERP Client", "email": "client@nbos.io"},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    sale = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/sales",
            json={
                "customer_id": cust["id"],
                "quantity": "1.000",
                "unit_price": "300.00",
                "sale_date": "2026-12-12",
                "status": "confirmed",
            },
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    assert (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/sales/{sale['id']}/create-invoice",
            headers=fin_no_erp_read,
        )
    ).status_code == 403

    purchase = (
        await client.post(
            f"/api/v1/organizations/{org_id}/erp/purchases",
            json={
                "vendor_id": vendor["id"],
                "quantity": "2.000",
                "unit_cost": "100.00",
                "purchase_date": "2026-12-10",
                "status": "received",
            },
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    await client.post(
        f"/api/v1/organizations/{org_id}/finance/transactions",
        json={
            "kind": "expense",
            "amount": "200.00",
            "currency": "USD",
            "transaction_date": "2026-12-10",
            "description": "Recorded purchase expense",
            "erp_purchase_id": purchase["id"],
        },
        headers=owner_headers,  # type: ignore[arg-type]
    )
    cancel_rec = await client.patch(
        f"/api/v1/organizations/{org_id}/erp/purchases/{purchase['id']}",
        json={"status": "cancelled"},
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert cancel_rec.status_code == 409

    # Won deal with linked project cannot reopen
    pipeline = (
        await client.get(
            f"/api/v1/organizations/{org_id}/crm/pipeline",
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    won_stage = next(s for s in pipeline["stages"] if s["is_won"])
    open_stage = next(s for s in pipeline["stages"] if not s["is_won"] and not s["is_lost"])
    deal = (
        await client.post(
            f"/api/v1/organizations/{org_id}/crm/deals",
            json={
                "title": "Won Deal With Project",
                "pipeline_id": pipeline["id"],
                "stage_id": won_stage["id"],
                "erp_customer_id": cust["id"],
                "value_amount": "5000.00",
            },
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    proj_from_deal = await client.post(
        f"/api/v1/organizations/{org_id}/crm/deals/{deal['id']}/create-project",
        json={"name": "Delivery Project"},
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert proj_from_deal.status_code == 201
    reopen_won = await client.patch(
        f"/api/v1/organizations/{org_id}/crm/deals/{deal['id']}",
        json={"stage_id": open_stage["id"]},
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert reopen_won.status_code == 409

    # Task dependency cancelled blocker unblocks completion & subtask cascade check
    t_parent = (
        await client.post(
            f"/api/v1/organizations/{org_id}/tasks",
            json={"title": "Parent Task", "project_id": proj_from_deal.json()["id"]},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    t_sub = (
        await client.post(
            f"/api/v1/organizations/{org_id}/tasks",
            json={
                "title": "Subtask",
                "parent_task_id": t_parent["id"],
                "project_id": proj_from_deal.json()["id"],
            },
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    t_blocker = (
        await client.post(
            f"/api/v1/organizations/{org_id}/tasks",
            json={"title": "Cancelled Blocker"},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    t_down = (
        await client.post(
            f"/api/v1/organizations/{org_id}/tasks",
            json={"title": "Downstream Dependent"},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    await client.post(
        f"/api/v1/organizations/{org_id}/tasks/{t_down['id']}/dependencies",
        json={"depends_on_task_id": t_blocker["id"]},
        headers=owner_headers,  # type: ignore[arg-type]
    )
    await client.post(
        f"/api/v1/organizations/{org_id}/tasks/{t_down['id']}/dependencies",
        json={"depends_on_task_id": t_sub["id"]},
        headers=owner_headers,  # type: ignore[arg-type]
    )
    # Deleting parent whose subtask blocks t_down must fail with 409
    assert (
        await client.delete(
            f"/api/v1/organizations/{org_id}/tasks/{t_parent['id']}",
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).status_code == 409

    # Cancelling blocker unblocks completion once subtask completes
    await client.patch(
        f"/api/v1/organizations/{org_id}/tasks/{t_blocker['id']}",
        json={"status": "cancelled"},
        headers=owner_headers,  # type: ignore[arg-type]
    )
    await client.patch(
        f"/api/v1/organizations/{org_id}/tasks/{t_sub['id']}",
        json={"status": "completed"},
        headers=owner_headers,  # type: ignore[arg-type]
    )
    complete_down = await client.patch(
        f"/api/v1/organizations/{org_id}/tasks/{t_down['id']}",
        json={"status": "completed"},
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert complete_down.status_code == 200
    assert complete_down.json()["status"] == "completed"


async def test_prompt09_ai_rag_mcp_security_atomicity_and_audit(
    p6_client: tuple[AsyncClient, Any, Any],
    db_session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ac, _, _ = p6_client
    org = await register_and_create_org(
        ac,
        email="ai-sec@nbos-p9.io",
        full_name="AI Sec Owner",
        org_name="AI Security Corp",
        org_slug="ai-security-corp",
        enabled_modules=["tasks", "crm", "erp_core", "finance", "projects", "ai_assistant"],
    )
    org_id = org["organization"]["id"]  # type: ignore[index]
    owner_headers = org["headers"]

    # Restricted AI user without finance.read or crm.read
    _, ai_basic_headers = await _invite_with_custom_role(
        ac,
        org_id=org_id,
        owner_headers=owner_headers,  # type: ignore[arg-type]
        email="ai-basic@nbos-p9.io",
        full_name="AI Basic User",
        slug="ai-basic-user",
        permissions=["org.read", "ai.use", "erp_core.read"],
    )

    # 1. Restricted collection deletion preserves finance.read restriction on child sources
    fin_coll = (
        await ac.post(
            f"/api/v1/organizations/{org_id}/ai/collections",
            json={
                "name": "Board Finance Vault",
                "description": "Restricted",
                "required_permission": "finance.read",
            },
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    src = (
        await ac.post(
            f"/api/v1/organizations/{org_id}/ai/knowledge",
            json={
                "title": "Q4 Margin Plan",
                "collection_id": fin_coll["id"],
                "required_permission": "ai.use",
                "content_text": "Confidential Q4 board net margin target is 42.5 percent.",
            },
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    assert (
        await ac.delete(
            f"/api/v1/organizations/{org_id}/ai/collections/{fin_coll['id']}",
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).status_code == 204
    assert (
        await ac.get(
            f"/api/v1/organizations/{org_id}/ai/knowledge/{src['id']}",
            headers=ai_basic_headers,
        )
    ).status_code == 403

    # 2. ERP Customer RAG sync does not leak Finance invoiced/balance numbers under erp_core.read
    cust = (
        await ac.post(
            f"/api/v1/organizations/{org_id}/erp/customers",
            json={"name": "Synced Client LLC", "email": "sync@client.io"},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    await ac.post(
        f"/api/v1/organizations/{org_id}/finance/invoices",
        json={
            "customer_id": cust["id"],
            "issue_date": "2026-12-01",
            "due_date": "2026-12-30",
            "status": "issued",
            "items": [{"description": "Retainer", "quantity": "1", "unit_price": "9876.54"}],
        },
        headers=owner_headers,  # type: ignore[arg-type]
    )
    synced = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/knowledge/sync-record",
        json={"entity_type": "erp_customer", "entity_id": cust["id"]},
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert synced.status_code == 201
    synced_detail = (
        await ac.get(
            f"/api/v1/organizations/{org_id}/ai/knowledge/{synced.json()['id']}",
            headers=ai_basic_headers,
        )
    ).json()
    assert "9876.54" not in synced_detail["extracted_text_preview"]
    assert "Total Invoiced" not in synced_detail["extracted_text_preview"]

    # 3. Unauthorized agent runs & action proposals filtered/rejected for ai_basic_headers
    fin_run = (
        await ac.post(
            f"/api/v1/organizations/{org_id}/ai/agents/finance_assistant/run",
            json={"goal": "Inspect quarterly margin"},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    assert (
        await ac.get(
            f"/api/v1/organizations/{org_id}/ai/agent-runs/{fin_run['id']}",
            headers=ai_basic_headers,
        )
    ).status_code == 403
    basic_runs = (
        await ac.get(
            f"/api/v1/organizations/{org_id}/ai/agent-runs",
            headers=ai_basic_headers,
        )
    ).json()
    assert all(r["id"] != fin_run["id"] for r in basic_runs)

    # 4. Action idempotency argument mismatch -> 409, and rollback atomicity on failure
    lead = (
        await ac.post(
            f"/api/v1/organizations/{org_id}/crm/leads",
            json={"full_name": "Atomic Rollback Lead"},
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    idem = "idem-prop-p9"
    p1 = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/actions",
        json={
            "action_type": "create_task",
            "arguments": {"title": "First Task"},
            "idempotency_key": idem,
        },
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert p1.status_code == 201
    p_mismatch = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/actions",
        json={
            "action_type": "create_task",
            "arguments": {"title": "Tampered Different Task"},
            "idempotency_key": idem,
        },
        headers=owner_headers,  # type: ignore[arg-type]
    )
    assert p_mismatch.status_code == 409

    # Rollback atomicity: draft communication fails during create_notification after add_interaction
    from nbos.services import ai_action_service

    async def _boom_notify(*_args: Any, **_kwargs: Any) -> Any:
        raise RuntimeError("Simulated downstream notification outage")

    monkeypatch.setattr(ai_action_service, "create_notification", _boom_notify)
    draft_prop = (
        await ac.post(
            f"/api/v1/organizations/{org_id}/ai/actions",
            json={
                "action_type": "draft_customer_communication",
                "arguments": {
                    "entity_type": "lead",
                    "entity_id": lead["id"],
                    "recipient_name": "Atomic Rollback Lead",
                    "channel": "email",
                    "subject": "Secret Proposal",
                    "body": "Sensitive body content",
                },
            },
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    with pytest.raises(RuntimeError, match="Simulated downstream notification outage"):
        await ac.post(
            f"/api/v1/organizations/{org_id}/ai/actions/{draft_prop['id']}/approve",
            headers=owner_headers,  # type: ignore[arg-type]
        )

    async with db_session_factory() as check_session:
        interactions = (
            await check_session.execute(
                select(CRMInteraction).where(
                    CRMInteraction.organization_id == uuid.UUID(org_id),
                    CRMInteraction.entity_id == uuid.UUID(lead["id"]),
                )
            )
        ).scalars().all()
        assert len(interactions) == 0

    # 5. SSRF metadata IPv6 & NAT64 blocked even when allow_private_loopback=True
    with pytest.raises(ValidationError):
        validate_outbound_url(
            "http://[fd00:ec2::254]/latest/meta-data", allow_private_loopback=True
        )
    with pytest.raises(ValidationError):
        validate_outbound_url(
            "http://[64:ff9b::169.254.169.254]/latest/meta-data", allow_private_loopback=True
        )

    # 6. MCP structuredContent secret redaction
    class _FakeMCPSession:
        async def initialize(self) -> None:
            return None

        async def call_tool(self, _name: str, arguments: dict[str, Any] | None = None) -> Any:
            _ = arguments
            return mcp_types.CallToolResult(
                content=[mcp_types.TextContent(type="text", text="ok sk-1234567890abcdef")],
                structuredContent={
                    "token": "Bearer secret-jwt-token",
                    "key": "AIzaSySecretFakeKeyForRedactionCheck",
                },
                isError=False,
            )

    res = await _invoke_session_tool(_FakeMCPSession(), "inspect", {}, 0.0)  # type: ignore[arg-type]
    assert "[REDACTED_CREDENTIAL]" in res.content
    assert res.structured_content is not None
    assert "secret-jwt-token" not in str(res.structured_content)
    assert "AIzaSySecretFakeKey" not in str(res.structured_content)

    # 7. Audit log secret redaction, filtering, and HTTP immutability (405)
    async with db_session_factory() as audit_sess:
        ev = await record_audit_event(
            audit_sess,
            action="security.redaction_test",
            entity_type="test_probe",
            entity_id="probe-1",
            organization_id=uuid.UUID(org_id),
            metadata={"api_key": "raw-secret-key", "note": "Bearer leaked-secret-token"},
        )
        await audit_sess.commit()
        saved = (
            await audit_sess.execute(select(AuditEvent).where(AuditEvent.id == ev.id))
        ).scalar_one()
        assert saved.metadata_json["api_key"] == "[REDACTED]"
        assert "leaked-secret-token" not in str(saved.metadata_json["note"])

    assert (
        await ac.delete(
            f"/api/v1/organizations/{org_id}/audit-events",
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).status_code == 405
    filtered_audits = (
        await ac.get(
            f"/api/v1/organizations/{org_id}/audit-events?outcome=success&entity_type=test_probe",
            headers=owner_headers,  # type: ignore[arg-type]
        )
    ).json()
    assert filtered_audits["total"] == 1


async def test_prompt09_password_reuse_and_audit_auth_events(client: AsyncClient) -> None:
    ctx = await register_and_create_org(
        client,
        email="pw-audit@nbos-p9.io",
        full_name="PW Audit Owner",
        org_name="PW Audit Corp",
        org_slug="pw-audit-corp",
    )
    org_id = ctx["organization"]["id"]  # type: ignore[index]
    headers = ctx["headers"]

    # Reusing the same password must be rejected with 422
    same_pw = await client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "StrongPass123!", "new_password": "StrongPass123!"},
        headers=headers,  # type: ignore[arg-type]
    )
    assert same_pw.status_code == 422

    # Wrong current password generates a denied auth.password.change audit event in org
    wrong_pw = await client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "WrongPassword999!", "new_password": "BrandNewPassword456!"},
        headers=headers,  # type: ignore[arg-type]
    )
    assert wrong_pw.status_code == 401

    # Switch organization generates organization.switch audit event
    switch_resp = await client.post(
        f"/api/v1/organizations/{org_id}/switch",
        headers=headers,  # type: ignore[arg-type]
    )
    assert switch_resp.status_code == 204

    audits = (
        await client.get(
            f"/api/v1/organizations/{org_id}/audit-events?limit=50",
            headers=headers,  # type: ignore[arg-type]
        )
    ).json()["items"]
    actions = {(item["action"], item["outcome"]) for item in audits}
    assert ("auth.password.change", "denied") in actions
    assert ("organization.switch", "success") in actions
