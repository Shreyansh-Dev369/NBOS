"""Prompt 06 tests: gateway, models, RAG, agents, approvals, MCP, and workflows."""

from __future__ import annotations

import json
import sys
import uuid
from collections.abc import AsyncIterator
from pathlib import Path

import httpx
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession
from tests.conftest import register_and_create_org
from tests.test_ai_rag import DeterministicEmbeddingDouble

from nbos.ai.providers.base import LLMResponse
from nbos.ai.registry import get_embedding_provider, get_llm_provider
from nbos.core.config import Settings, get_settings
from nbos.core.rate_limit import rate_limiter
from nbos.db.models import AIActionProposal
from nbos.db.session import get_db_session
from nbos.main import create_app


class Prompt06ScriptedLLM:
    """Deterministic LLM double supporting dynamic scripted responses & write proposals."""

    provider_name = "openai"
    model_name = "gpt-4o-mini"

    def __init__(self) -> None:
        self.prompts: list[tuple[str, str]] = []
        self.next_text: str | None = None
        self.next_action: dict[str, object] | None = None

    async def generate(self, *, system_prompt: str, user_prompt: str) -> LLMResponse:
        self.prompts.append((system_prompt, user_prompt))
        if self.next_text is not None:
            content = self.next_text
            self.next_text = None
        else:
            content = "Retrieved Facts:\n- Verified workspace intelligence context."
            if "INV-0001" in user_prompt:
                content += "\n- Invoice INV-0001 present in authorized finance ledger."
            if "PRJ-" in user_prompt:
                content += "\n- Project delivery metrics included from authorized workspace."
            if self.next_action is not None:
                content += f"\n```nbos_action\n{json.dumps(self.next_action)}\n```"
                self.next_action = None
        return LLMResponse(
            provider=self.provider_name,
            model=self.model_name,
            content=content,
            input_tokens=180,
            output_tokens=55,
            total_tokens=235,
        )


@pytest.fixture
async def p6_client(
    test_settings: Settings,
    db_session_factory,
) -> AsyncIterator[tuple[AsyncClient, Prompt06ScriptedLLM, object]]:
    rate_limiter.reset()
    app = create_app(test_settings)
    llm_double = Prompt06ScriptedLLM()

    async def _override_session() -> AsyncIterator[AsyncSession]:
        async with db_session_factory() as session:
            yield session

    app.dependency_overrides[get_settings] = lambda: test_settings
    app.dependency_overrides[get_db_session] = _override_session
    app.dependency_overrides[get_llm_provider] = lambda: llm_double
    app.dependency_overrides[get_embedding_provider] = lambda: DeterministicEmbeddingDouble()

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://testserver",
    ) as ac:
        yield ac, llm_double, db_session_factory


async def _invite_member(
    ac: AsyncClient,
    *,
    org_id: str,
    owner_headers: dict[str, str],
    email: str,
    full_name: str,
    role_slug: str = "employee",
) -> tuple[dict[str, str], str]:
    roles = (await ac.get(f"/api/v1/organizations/{org_id}/roles", headers=owner_headers)).json()
    role = next(r for r in roles if r["slug"] == role_slug)
    inv = (
        await ac.post(
            f"/api/v1/organizations/{org_id}/invitations",
            json={"email": email, "role_id": role["id"]},
            headers=owner_headers,
        )
    ).json()
    reg = (
        await ac.post(
            "/api/v1/auth/register",
            json={"email": email, "full_name": full_name, "password": "StrongPassword123!"},
        )
    ).json()
    headers = {"Authorization": f"Bearer {reg['access_token']}"}
    await ac.post(
        "/api/v1/invitations/accept",
        json={"token": inv["invitation_token"]},
        headers=headers,
    )
    return headers, str(reg["user"]["id"])


async def test_model_registry_gateway_enable_disable_and_usage_by_user(
    p6_client: tuple[AsyncClient, Prompt06ScriptedLLM, object],
) -> None:
    ac, _llm, _factory = p6_client
    org = await register_and_create_org(
        ac,
        email="models@nbos-p6.io",
        full_name="Models Admin",
        org_name="Models Org",
        org_slug="models-org-p6",
        enabled_modules=["tasks", "ai_assistant"],
    )
    org_id = str(org["organization"]["id"])  # type: ignore[index]
    owner_headers: dict[str, str] = org["headers"]  # type: ignore[assignment]
    emp_headers, _ = await _invite_member(
        ac,
        org_id=org_id,
        owner_headers=owner_headers,
        email="emp-models@nbos-p6.io",
        full_name="Regular Emp",
    )

    models_resp = await ac.get(
        f"/api/v1/organizations/{org_id}/ai/models", headers=owner_headers
    )
    assert models_resp.status_code == 200
    models = models_resp.json()
    assert any(m["model_id"] == "gpt-4o-mini" and m["cost_known"] is True for m in models)

    # Employee cannot mutate model registry configuration
    emp_put = await ac.put(
        f"/api/v1/organizations/{org_id}/ai/models",
        json={
            "provider": "openai",
            "model_id": "gpt-4o-mini",
            "capability": "chat",
            "display_name": "GPT-4o Mini",
            "is_enabled": False,
        },
        headers=emp_headers,
    )
    assert emp_put.status_code == 403

    # Owner disables openai/gpt-4o-mini -> assistant rejects inference cleanly
    dis = await ac.put(
        f"/api/v1/organizations/{org_id}/ai/models",
        json={
            "provider": "openai",
            "model_id": "gpt-4o-mini",
            "capability": "chat",
            "display_name": "GPT-4o Mini",
            "is_enabled": False,
        },
        headers=owner_headers,
    )
    assert dis.status_code == 200
    assert dis.json()["is_enabled"] is False

    blocked = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/assistant/chat",
        json={"message": "Summarize my tasks"},
        headers=owner_headers,
    )
    assert blocked.status_code == 422

    # Re-enable and run streamed chat + check usage by_user breakdown
    await ac.put(
        f"/api/v1/organizations/{org_id}/ai/models",
        json={
            "provider": "openai",
            "model_id": "gpt-4o-mini",
            "capability": "chat",
            "display_name": "GPT-4o Mini",
            "is_enabled": True,
            "is_default": True,
        },
        headers=owner_headers,
    )
    sse = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/assistant/chat/stream",
        json={"message": "What are our active tasks?", "date_from": "2026-01-01"},
        headers=owner_headers,
    )
    assert sse.status_code == 200
    assert "event: delta" in sse.text
    assert "event: done" in sse.text

    usage = (
        await ac.get(f"/api/v1/organizations/{org_id}/ai/usage", headers=owner_headers)
    ).json()
    assert len(usage["by_user"]) >= 1
    assert usage["cost_known_requests"] >= 1


async def test_rag_versioning_url_ssrf_business_sync_and_hybrid_diagnostics(
    p6_client: tuple[AsyncClient, Prompt06ScriptedLLM, object],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ac, _llm, _factory = p6_client
    org = await register_and_create_org(
        ac,
        email="rag6@nbos-p6.io",
        full_name="RAG Six",
        org_name="RAG Six Org",
        org_slug="rag-six-org",
        enabled_modules=["tasks", "projects", "ai_assistant"],
    )
    org_id = str(org["organization"]["id"])  # type: ignore[index]
    owner_headers: dict[str, str] = org["headers"]  # type: ignore[assignment]
    emp_headers, _ = await _invite_member(
        ac,
        org_id=org_id,
        owner_headers=owner_headers,
        email="staff6@nbos-p6.io",
        full_name="Staff Six",
    )

    # 1. Paste text ingestion -> edits create immutable version history
    pasted = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/knowledge",
        json={
            "title": "Onboarding Handbook",
            "source_type": "text",
            "content_text": "# Onboarding\nEvery employee completes security review in week 1.",
        },
        headers=owner_headers,
    )
    assert pasted.status_code == 201, pasted.text
    src_id = pasted.json()["id"]

    patched = await ac.patch(
        f"/api/v1/organizations/{org_id}/ai/knowledge/{src_id}",
        json={
            "title": "Onboarding Handbook v2",
            "content_text": (
                "# Onboarding\nEvery employee completes security & SOC2 review in week 1."
            ),
        },
        headers=owner_headers,
    )
    assert patched.status_code == 200
    assert patched.json()["version"] == 2
    detail = (
        await ac.get(
            f"/api/v1/organizations/{org_id}/ai/knowledge/{src_id}",
            headers=owner_headers,
        )
    ).json()
    assert len(detail["versions"]) == 2

    # 2. SSRF protection blocks localhost, link-local metadata, private IP & file scheme
    for bad_url in (
        "http://127.0.0.1:8000/api/v1/health",
        "http://169.254.169.254/latest/meta-data/",
        "http://localhost/secret",
        "file:///etc/passwd",
    ):
        ssrf_res = await ac.post(
            f"/api/v1/organizations/{org_id}/ai/knowledge/url",
            json={"url": bad_url},
            headers=owner_headers,
        )
        assert ssrf_res.status_code == 422, f"Expected SSRF block for {bad_url}"

    # Mock safe external HTTPS page fetch and verify script tags are stripped
    class _SafeUrlResp:
        status_code = 200
        is_redirect = False
        headers = {"content-type": "text/html; charset=utf-8"}
        content = (
            b"<html><head><script>alert('xss')</script></head>"
            b"<body><h1>Vendor Policy</h1><p>Quarterly vendor audits apply.</p></body></html>"
        )

    class _MockHttpClient:
        def __init__(self, *args: object, **kwargs: object) -> None:
            pass

        async def __aenter__(self) -> _MockHttpClient:
            return self

        async def __aexit__(self, *args: object) -> None:
            return None

        async def get(self, *args: object, **kwargs: object) -> _SafeUrlResp:
            return _SafeUrlResp()

    monkeypatch.setattr(
        "nbos.ai.security.socket.getaddrinfo",
        lambda *_a, **_k: [(2, 1, 6, "", ("93.184.216.34", 443))],
    )
    monkeypatch.setattr(httpx, "AsyncClient", _MockHttpClient)

    url_res = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/knowledge/url",
        json={"url": "https://docs.example.org/vendor-policy", "title": "Vendor Policy Web"},
        headers=owner_headers,
    )
    assert url_res.status_code == 201, url_res.text
    url_detail = (
        await ac.get(
            f"/api/v1/organizations/{org_id}/ai/knowledge/{url_res.json()['id']}",
            headers=owner_headers,
        )
    ).json()
    assert "Quarterly vendor audits" in url_detail["extracted_text_preview"]
    assert "alert('xss')" not in url_detail["extracted_text_preview"]

    # 3. Business record sync enforces source module RBAC
    proj = (
        await ac.post(
            f"/api/v1/organizations/{org_id}/projects",
            json={"name": "Zero Trust Rollout", "priority": "high"},
            headers=owner_headers,
        )
    ).json()
    synced = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/knowledge/sync-record",
        json={"entity_type": "project", "entity_id": proj["id"]},
        headers=owner_headers,
    )
    assert synced.status_code == 201, synced.text
    assert synced.json()["required_permission"] == "projects.read"

    # 4. Hybrid search diagnostics returns vector + lexical scores & timing
    diag = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/rag/search/diagnostics",
        json={"query": "SOC2 onboarding security", "min_similarity": 0.05},
        headers=emp_headers,
    )
    assert diag.status_code == 200
    body = diag.json()
    assert body["diagnostics"]["embedding_configured"] is True
    assert body["diagnostics"]["candidate_count"] >= 1
    assert any(c["source_id"] == src_id for c in body["chunks"])


async def test_specialist_agents_tool_registry_and_expanded_approvals(
    p6_client: tuple[AsyncClient, Prompt06ScriptedLLM, object],
    client: AsyncClient,
) -> None:
    ac, llm_double, db_factory = p6_client
    org = await register_and_create_org(
        ac,
        email="agents@nbos-p6.io",
        full_name="Agent Owner",
        org_name="Agents Org",
        org_slug="agents-org-p6",
        enabled_modules=["tasks", "projects", "crm", "erp_core", "finance", "ai_assistant"],
    )
    org_id = str(org["organization"]["id"])  # type: ignore[index]
    owner_headers: dict[str, str] = org["headers"]  # type: ignore[assignment]
    emp_headers, _ = await _invite_member(
        ac,
        org_id=org_id,
        owner_headers=owner_headers,
        email="emp-agents@nbos-p6.io",
        full_name="Limited Staff",
    )

    tools = (
        await ac.get(f"/api/v1/organizations/{org_id}/ai/tools", headers=owner_headers)
    ).json()
    assert any(t["tool_id"] == "update_task" for t in tools)
    assert any(t["tool_id"] == "draft_customer_communication" for t in tools)

    agents = (
        await ac.get(f"/api/v1/organizations/{org_id}/ai/agents", headers=owner_headers)
    ).json()
    assert {a["agent_code"] for a in agents} == {
        "business_intelligence",
        "crm_assistant",
        "project_operations",
        "finance_assistant",
    }

    # Finance Assistant is strictly read-only even if model proposes an invoice mutation
    llm_double.next_action = {
        "action_type": "create_task",
        "preview_summary": "Sneaky mutation from finance agent",
        "arguments": {"title": "Should be blocked"},
    }
    fin_run = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/agents/finance_assistant/run",
        json={"goal": "Summarize current finance status"},
        headers=owner_headers,
    )
    assert fin_run.status_code == 200, fin_run.text
    assert fin_run.json()["proposed_actions"] == []
    assert "Blocked disallowed action" in fin_run.json()["summary"]

    # Employee without finance.read is blocked cleanly from Finance Assistant
    emp_fin = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/agents/finance_assistant/run",
        json={"goal": "Leak invoice totals"},
        headers=emp_headers,
    )
    assert emp_fin.status_code == 403

    # Project Operations agent stages create_project -> zero projects until approved
    llm_double.next_action = {
        "action_type": "create_project",
        "preview_summary": "Create Q1 AI Rollout project",
        "arguments": {"name": "Q1 AI Rollout", "priority": "high"},
    }
    proj_run = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/agents/project_operations/run",
        json={"goal": "Launch Q1 AI Rollout project"},
        headers=owner_headers,
    )
    assert proj_run.status_code == 200, proj_run.text
    assert proj_run.json()["status"] == "awaiting_approval"
    prop_id = proj_run.json()["proposed_actions"][0]["id"]

    # Tampered payload SHA fails safely
    async with db_factory() as db_sess:  # type: ignore[operator]
        prop = await db_sess.get(AIActionProposal, uuid.UUID(prop_id))
        assert prop is not None
        orig_sha = prop.payload_sha256
        prop.payload_sha256 = "0" * 64
        await db_sess.commit()

    tampered = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/actions/{prop_id}/approve",
        headers=owner_headers,
    )
    assert tampered.status_code == 409

    # Restore SHA and approve -> real project created cleanly
    async with db_factory() as db_sess:  # type: ignore[operator]
        prop = await db_sess.get(AIActionProposal, uuid.UUID(prop_id))
        assert prop is not None
        prop.payload_sha256 = orig_sha
        await db_sess.commit()

    approved = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/actions/{prop_id}/approve",
        headers=owner_headers,
    )
    assert approved.status_code == 200, approved.text
    assert approved.json()["execution_result_json"]["name"] == "Q1 AI Rollout"

    # CRM communication draft stays explicitly un-sent after approval
    draft_prop = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/actions",
        json={
            "action_type": "draft_customer_communication",
            "arguments": {
                "recipient_name": "Acme Buyer",
                "channel": "email",
                "subject": "Quarterly Renewal Check-in",
                "body": "Hello Acme team, checking in on your deployment.",
            },
        },
        headers=owner_headers,
    )
    assert draft_prop.status_code == 201
    draft_exec = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/actions/{draft_prop.json()['id']}/approve",
        headers=owner_headers,
    )
    assert draft_exec.status_code == 200
    assert draft_exec.json()["execution_result_json"]["status"] == "draft_prepared_not_sent"
    assert draft_exec.json()["execution_result_json"]["external_send"] is False

    # Unconfigured provider returns 503 honestly & logs unconfigured run
    unconf_org = await register_and_create_org(
        client,
        email="noai-ag@nbos-p6.io",
        full_name="NoAI",
        org_name="NoAI Agents",
        org_slug="noai-agents-p6",
        enabled_modules=["ai_assistant"],
    )
    unconf_id = str(unconf_org["organization"]["id"])  # type: ignore[index]
    unconf_res = await client.post(
        f"/api/v1/organizations/{unconf_id}/ai/agents/business_intelligence/run",
        json={"goal": "Summarize business"},
        headers=unconf_org["headers"],  # type: ignore[arg-type]
    )
    assert unconf_res.status_code == 503
    runs = (
        await client.get(
            f"/api/v1/organizations/{unconf_id}/ai/agent-runs",
            headers=unconf_org["headers"],  # type: ignore[arg-type]
        )
    ).json()
    assert len(runs) == 1
    assert runs[0]["status"] == "unconfigured"


async def test_mcp_real_local_server_discovery_allowlist_execution_and_ssrf(
    p6_client: tuple[AsyncClient, Prompt06ScriptedLLM, object],
) -> None:
    ac, _llm, _factory = p6_client
    org = await register_and_create_org(
        ac,
        email="mcp@nbos-p6.io",
        full_name="MCP Admin",
        org_name="MCP Org",
        org_slug="mcp-org-p6",
        enabled_modules=["ai_assistant"],
    )
    org_id = str(org["organization"]["id"])  # type: ignore[index]
    owner_headers: dict[str, str] = org["headers"]  # type: ignore[assignment]
    emp_headers, _ = await _invite_member(
        ac,
        org_id=org_id,
        owner_headers=owner_headers,
        email="emp-mcp@nbos-p6.io",
        full_name="Emp MCP",
    )

    # 1. HTTP SSRF block on metadata & localhost without opt-in
    for bad_ep in ("http://169.254.169.254/mcp", "http://127.0.0.1:9999/mcp"):
        bad_mcp = await ac.post(
            f"/api/v1/organizations/{org_id}/integrations/mcp",
            json={
                "name": "Bad SSRF Server",
                "slug": f"ssrf-{uuid.uuid4().hex[:6]}",
                "transport": "streamable_http",
                "endpoint_url": bad_ep,
                "allow_private_network": False,
            },
            headers=owner_headers,
        )
        assert bad_mcp.status_code == 422

    # 2. Shell metacharacters rejected in stdio MCP commands
    bad_cmd = await ac.post(
        f"/api/v1/organizations/{org_id}/integrations/mcp",
        json={
            "name": "Bad Shell",
            "slug": "bad-shell",
            "transport": "stdio",
            "stdio_command": "python; rm -rf /",
            "stdio_args": ["-c", "print(1)"],
        },
        headers=owner_headers,
    )
    assert bad_cmd.status_code == 422

    # 3. Connect to REAL local Python FastMCP stdio server & discover tools
    server_script = str((Path(__file__).parent / "mcp_test_server.py").resolve())
    created = await ac.post(
        f"/api/v1/organizations/{org_id}/integrations/mcp",
        json={
            "name": "Local Fulfillment MCP",
            "slug": "local-fulfillment",
            "transport": "stdio",
            "stdio_command": sys.executable,
            "stdio_args": [server_script],
            "auth_type": "bearer",
            "auth_secret": "sk-topsecret-mcp-token-1234",
            "is_enabled": True,
        },
        headers=owner_headers,
    )
    assert created.status_code == 201, created.text
    srv = created.json()
    srv_id = srv["id"]
    # Auth secret NEVER returned in API read payload
    assert "sk-topsecret" not in json.dumps(srv)
    assert srv["has_auth_secret"] is True

    disc = await ac.post(
        f"/api/v1/organizations/{org_id}/integrations/mcp/{srv_id}/discover",
        headers=owner_headers,
    )
    assert disc.status_code == 200, disc.text
    disc_data = disc.json()
    assert disc_data["status"] == "connected"
    tools = {t["tool_name"]: t for t in disc_data["tools"]}
    assert {"lookup_order_eta", "inspect_secret_masking", "oversized_dump"} <= set(tools)
    # Default-deny: discovered tools start disabled
    assert all(t["is_enabled"] is False for t in tools.values())

    eta_tool = tools["lookup_order_eta"]
    # Disabled tool execution rejected cleanly
    unallowed = await ac.post(
        f"/api/v1/organizations/{org_id}/integrations/mcp/{srv_id}/tools/{eta_tool['id']}/execute",
        json={"arguments": {"order_ref": "SO-404"}},
        headers=owner_headers,
    )
    assert unallowed.status_code == 403

    # Enable tools for admin (`integrations.manage`) and test execution + masking
    for tname in ("lookup_order_eta", "inspect_secret_masking", "oversized_dump"):
        tid = tools[tname]["id"]
        en = await ac.patch(
            f"/api/v1/organizations/{org_id}/integrations/mcp/{srv_id}/tools/{tid}",
            json={"is_enabled": True, "required_permission": "integrations.manage"},
            headers=owner_headers,
        )
        assert en.status_code == 200

    # Wrong schema arg type rejected cleanly
    bad_schema = await ac.post(
        f"/api/v1/organizations/{org_id}/integrations/mcp/{srv_id}/tools/{eta_tool['id']}/execute",
        json={"arguments": {}},
        headers=owner_headers,
    )
    assert bad_schema.status_code == 422

    # Employee lacking integrations.manage blocked from execution
    emp_run = await ac.post(
        f"/api/v1/organizations/{org_id}/integrations/mcp/{srv_id}/tools/{eta_tool['id']}/execute",
        json={"arguments": {"order_ref": "SO-900"}},
        headers=emp_headers,
    )
    assert emp_run.status_code == 403

    # Real execution returns real tool result
    ok_exec = await ac.post(
        f"/api/v1/organizations/{org_id}/integrations/mcp/{srv_id}/tools/{eta_tool['id']}/execute",
        json={"arguments": {"order_ref": "so-900"}},
        headers=owner_headers,
    )
    assert ok_exec.status_code == 200, ok_exec.text
    assert ok_exec.json()["status"] == "ok"
    assert "NBOS Freight" in ok_exec.json()["content"]

    # Secret masking in external tool output
    sec_tool = tools["inspect_secret_masking"]
    sec_exec = await ac.post(
        f"/api/v1/organizations/{org_id}/integrations/mcp/{srv_id}/tools/{sec_tool['id']}/execute",
        json={"arguments": {"label": "hdr"}},
        headers=owner_headers,
    )
    assert sec_exec.status_code == 200
    assert "sk-live-secret-token" not in sec_exec.json()["content"]
    assert "[REDACTED_CREDENTIAL]" in sec_exec.json()["content"]

    # Oversized 40KB+ payload truncated cleanly at 32KB
    big_tool = tools["oversized_dump"]
    big_exec = await ac.post(
        f"/api/v1/organizations/{org_id}/integrations/mcp/{srv_id}/tools/{big_tool['id']}/execute",
        json={"arguments": {"repeat": 2500}},
        headers=owner_headers,
    )
    assert big_exec.status_code == 200
    assert big_exec.json()["truncated"] is True


async def test_workflow_automation_events_conditions_idempotency_retry_and_isolation(
    p6_client: tuple[AsyncClient, Prompt06ScriptedLLM, object],
) -> None:
    ac, _llm, _factory = p6_client
    org_a = await register_and_create_org(
        ac,
        email="wf-a@nbos-p6.io",
        full_name="WF Admin A",
        org_name="WF Org A",
        org_slug="wf-org-a-p6",
        enabled_modules=["tasks", "erp_core", "crm", "finance", "projects", "ai_assistant"],
    )
    org_a_id = str(org_a["organization"]["id"])  # type: ignore[index]
    owner_a: dict[str, str] = org_a["headers"]  # type: ignore[assignment]

    org_b = await register_and_create_org(
        ac,
        email="wf-b@nbos-p6.io",
        full_name="WF Admin B",
        org_name="WF Org B",
        org_slug="wf-org-b-p6",
        enabled_modules=["tasks", "erp_core", "crm", "ai_assistant"],
    )
    owner_b: dict[str, str] = org_b["headers"]  # type: ignore[assignment]

    # 1. AI-assisted workflow suggestion validates schema cleanly
    sug = await ac.post(
        f"/api/v1/organizations/{org_a_id}/ai/workflows/suggest",
        json={"goal": "Notify sales team whenever a CRM deal is won"},
        headers=owner_a,
    )
    assert sug.status_code == 200
    assert sug.json()["draft"]["trigger_event"] == "deal.won"

    # 2. Create real event-triggered workflow: referral lead creates onboarding task + notification
    wf_create = await ac.post(
        f"/api/v1/organizations/{org_a_id}/ai/workflows",
        json={
            "name": "Referral Lead Fast-Track",
            "description": "Creates follow-up task when referral lead arrives.",
            "trigger_event": "lead.created",
            "conditions": [{"field": "source", "op": "eq", "value": "referral"}],
            "actions": [
                {
                    "action_type": "create_task",
                    "config": {
                        "title": "Follow up referral lead {full_name}",
                        "priority": "high",
                    },
                },
                {
                    "action_type": "create_notification",
                    "config": {
                        "title": "Referral lead arrived: {full_name}",
                        "required_permission": "crm.read",
                    },
                },
            ],
            "is_enabled": True,
            "retry_limit": 2,
        },
        headers=owner_a,
    )
    assert wf_create.status_code == 201, wf_create.text
    wf_id = wf_create.json()["id"]

    # Non-matching condition does NOT trigger workflow
    await ac.post(
        f"/api/v1/organizations/{org_a_id}/crm/leads",
        json={"full_name": "Inbound Lead", "source": "inbound"},
        headers=owner_a,
    )
    # Matching condition triggers lead.created workflow automatically!
    await ac.post(
        f"/api/v1/organizations/{org_a_id}/crm/leads",
        json={"full_name": "Elena Referral", "source": "referral"},
        headers=owner_a,
    )

    tasks_list = (
        await ac.get(f"/api/v1/organizations/{org_a_id}/tasks", headers=owner_a)
    ).json()
    assert any("Follow up referral lead Elena Referral" in t["title"] for t in tasks_list["items"])
    assert tasks_list["total"] == 1

    runs = (
        await ac.get(f"/api/v1/organizations/{org_a_id}/ai/workflows/runs", headers=owner_a)
    ).json()
    assert len(runs) == 1
    assert runs[0]["status"] == "succeeded"

    # 3. Duplicate idempotency key test: re-testing with same event_id rejects with 409 Conflict
    dup_test = await ac.post(
        f"/api/v1/organizations/{org_a_id}/ai/workflows/{wf_id}/test",
        json={
            "event_id": runs[0]["event_id"],
            "payload": {"full_name": "Elena Referral", "source": "referral"},
        },
        headers=owner_a,
    )
    assert dup_test.status_code == 409

    # 4. Failing workflow logs failure cleanly + supports bounded retry
    fail_wf = (
        await ac.post(
            f"/api/v1/organizations/{org_a_id}/ai/workflows",
            json={
                "name": "Simulated Retry Workflow",
                "trigger_event": "project.created",
                "conditions": [],
                "actions": [
                    {
                        "action_type": "create_task",
                        "config": {"simulate_error": "Transient downstream timeout"},
                    }
                ],
                "is_enabled": False,
                "retry_limit": 1,
            },
            headers=owner_a,
        )
    ).json()
    test_fail = await ac.post(
        f"/api/v1/organizations/{org_a_id}/ai/workflows/{fail_wf['id']}/test",
        json={"payload": {"name": "Retry Proj"}},
        headers=owner_a,
    )
    assert test_fail.status_code == 200
    assert test_fail.json()["status"] == "failed"
    run_id = test_fail.json()["id"]

    # Fix config & retry -> succeeds on attempt 2!
    await ac.patch(
        f"/api/v1/organizations/{org_a_id}/ai/workflows/{fail_wf['id']}",
        json={
            "actions": [
                {
                    "action_type": "create_notification",
                    "config": {
                        "title": "Recovered workflow alert",
                        "required_permission": "org.read",
                    },
                }
            ]
        },
        headers=owner_a,
    )
    retried = await ac.post(
        f"/api/v1/organizations/{org_a_id}/ai/workflows/runs/{run_id}/retry",
        headers=owner_a,
    )
    assert retried.status_code == 200
    assert retried.json()["status"] == "succeeded"
    assert retried.json()["attempt_count"] == 2

    # 5. Cross-tenant isolation prevents Org B from reading Org A workflows or runs
    cross_get = await ac.get(
        f"/api/v1/organizations/{org_a_id}/ai/workflows", headers=owner_b
    )
    assert cross_get.status_code == 403
