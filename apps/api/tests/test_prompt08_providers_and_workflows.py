"""Prompt 08 verification tests: providers, RAG lifecycle, HTTP MCP, and action rollback."""

from __future__ import annotations

import asyncio
import json
import os
import socket
import subprocess
import sys
import uuid
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

import httpx
import pytest
import uvicorn
from httpx import AsyncClient
from mcp.server.fastmcp import FastMCP
from sqlalchemy import select
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse
from tests.conftest import register_and_create_org
from tests.test_prompt06_ai_intelligence import Prompt06ScriptedLLM, p6_client  # noqa: F401

from nbos.ai.providers.base import validate_model_identifier
from nbos.ai.providers.http_client import post_json_with_retry
from nbos.ai.providers.openai import OpenAIEmbeddingProvider, OpenAILLMProvider
from nbos.ai.providers.unconfigured import UnconfiguredEmbeddingProvider
from nbos.ai.registry import (
    CANONICAL_MODEL_CATALOG,
    estimate_cost_usd,
    resolve_embedding_provider,
    resolve_llm_provider_for_model,
)
from nbos.core.config import Settings
from nbos.core.errors import AppError, ValidationError
from nbos.db.models import AIActionProposal, AuditEvent

_ = p6_client


def _free_loopback_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


async def test_prompt08_provider_hardening_model_validation_and_retry(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify 2026 model defaults, cross-provider key isolation, and HTTP error/retry logic."""
    assert any(
        m.provider == "gemini" and m.model_id == "gemini-embedding-001" and m.embedding_dim == 3072
        for m in CANONICAL_MODEL_CATALOG
    )
    assert all(m.model_id != "text-embedding-004" for m in CANONICAL_MODEL_CATALOG)
    assert estimate_cost_usd(
        model="gemini-embedding-001", input_tokens=1_000_000, output_tokens=0
    ) == Decimal("0.150000")

    # Cross-provider key isolation: OpenAI LLM key must NEVER leak into Gemini embedding provider
    mixed_cfg = Settings(
        environment="test",
        jwt_secret_key="test-secret-key-with-more-than-thirty-two-characters",
        llm_provider="openai",
        llm_api_key="sk-openai-only-key",
        embedding_provider="gemini",
        embedding_api_key="",
        embedding_model="gemini-embedding-001",
    )
    emb = resolve_embedding_provider(mixed_cfg)
    assert isinstance(emb, UnconfiguredEmbeddingProvider)

    # Same-provider fallback remains intact
    same_cfg = Settings(
        environment="test",
        jwt_secret_key="test-secret-key-with-more-than-thirty-two-characters",
        llm_provider="gemini",
        llm_api_key="gem-shared-key",
        llm_model="gemini-2.5-flash",
        embedding_provider="gemini",
        embedding_api_key="",
        embedding_model="gemini-embedding-001",
    )
    emb_same = resolve_embedding_provider(same_cfg)
    assert emb_same.provider_name == "gemini"
    assert emb_same.model_name == "gemini-embedding-001"

    # Both Gemini & OpenAI adapters enforce strict model identifier allowlisting
    for bad in ("gpt-4o/../admin", "gpt-4o?leak=1", "gemini-2.5#frag"):
        with pytest.raises(ValidationError):
            OpenAILLMProvider(api_key="sk-test", model=bad)
        with pytest.raises(ValidationError):
            OpenAIEmbeddingProvider(api_key="sk-test", model=bad)
        with pytest.raises(ValidationError):
            validate_model_identifier(bad)
        with pytest.raises(ValidationError):
            resolve_llm_provider_for_model(same_cfg, model_override=bad)

    # HTTP retry respects bounded Retry-After and normalizes malformed JSON payloads cleanly
    sleeps: list[float] = []

    async def _fake_sleep(delay: float) -> None:
        sleeps.append(delay)

    monkeypatch.setattr(asyncio, "sleep", _fake_sleep)

    attempts = 0

    class RetryResp:
        def __init__(
            self, status_code: int, body: object = None, headers: dict[str, str] | None = None
        ) -> None:
            self.status_code = status_code
            self._body = body
            self.headers = headers or {}

        def json(self) -> object:
            if isinstance(self._body, Exception):
                raise self._body
            return self._body

    class RateLimitThenOkClient:
        def __init__(self, *args: object, **kwargs: object) -> None:
            pass

        async def __aenter__(self) -> RateLimitThenOkClient:
            return self

        async def __aexit__(self, *args: object) -> None:
            return None

        async def post(self, *args: object, **kwargs: object) -> RetryResp:
            nonlocal attempts
            attempts += 1
            if attempts == 1:
                return RetryResp(429, {"error": "rate limit"}, headers={"retry-after": "1.5"})
            return RetryResp(200, {"ok": True})

    monkeypatch.setattr(httpx, "AsyncClient", RateLimitThenOkClient)
    res = await post_json_with_retry(
        url="https://api.openai.com/v1/chat/completions",
        headers={"Authorization": "Bearer sk-test"},
        payload={"model": "gpt-4o-mini"},
        provider_label="OpenAI",
        max_retries=1,
    )
    assert res == {"ok": True}
    assert sleeps == [1.5]

    class MalformedJsonClient(RateLimitThenOkClient):
        async def post(self, *args: object, **kwargs: object) -> RetryResp:
            return RetryResp(200, ValueError("not json"))

    monkeypatch.setattr(httpx, "AsyncClient", MalformedJsonClient)
    with pytest.raises(AppError) as bad_json_err:
        await post_json_with_retry(
            url="https://api.openai.com/v1/chat/completions",
            headers={"Authorization": "Bearer sk-test"},
            payload={"model": "gpt-4o-mini"},
            provider_label="OpenAI",
            max_retries=0,
        )
    assert bad_json_err.value.status_code == 502
    assert bad_json_err.value.code == "llm_provider_invalid_response"


def test_prompt08_validate_env_embedding_checks() -> None:
    """Verify scripts/validate_env.py rejects invalid or keyless embedding provider configs."""
    script_path = Path(__file__).resolve().parents[3] / "scripts" / "validate_env.py"
    env = os.environ.copy()
    env.update(
        {
            "ENVIRONMENT": "development",
            "DATABASE_URL": "postgresql+asyncpg://nbos:pw@localhost:5432/nbos",
            "LLM_PROVIDER": "openai",
            "LLM_API_KEY": "sk-test-llm-key",
            "EMBEDDING_PROVIDER": "gemini",
            "EMBEDDING_API_KEY": "",
        }
    )
    proc = subprocess.run(  # noqa: S603
        [sys.executable, str(script_path)],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 1
    assert "EMBEDDING_API_KEY" in proc.stderr


async def test_prompt08_rag_update_reindexing_deletion_and_cross_module_grounding(
    p6_client: tuple[AsyncClient, Prompt06ScriptedLLM, object],  # noqa: F811
) -> None:
    """Verify RAG edit->re-index->delete lifecycle and cross-module grounding."""
    ac, llm_double, _factory = p6_client
    org_a = await register_and_create_org(
        ac,
        email="p8-rag-a@nbos.io",
        full_name="P8 Owner A",
        org_name="P8 Grounding Org A",
        org_slug="p8-grounding-a",
        enabled_modules=["tasks", "erp_core", "crm", "finance", "projects", "ai_assistant"],
    )
    org_b = await register_and_create_org(
        ac,
        email="p8-rag-b@nbos.io",
        full_name="P8 Owner B",
        org_name="P8 Grounding Org B",
        org_slug="p8-grounding-b",
        enabled_modules=["ai_assistant"],
    )
    org_a_id = str(org_a["organization"]["id"])  # type: ignore[index]
    headers_a: dict[str, str] = org_a["headers"]  # type: ignore[assignment]
    headers_b: dict[str, str] = org_b["headers"]  # type: ignore[assignment]

    # Seed Org B secret doc -> must never appear in Org A RAG or chat
    await ac.post(
        f"/api/v1/organizations/{org_b['organization']['id']}/ai/knowledge",  # type: ignore[index]
        json={
            "title": "Tenant B Confidential Policy",
            "content_text": "Tenant B secret escalation SLA is 999 minutes.",
        },
        headers=headers_b,
    )

    # Seed Org A CRM, ERP, Finance, Project, and Task records
    lead = (
        await ac.post(
            f"/api/v1/organizations/{org_a_id}/crm/leads",
            json={"full_name": "Kiran Sterling", "company_name": "Sterling Logistics"},
            headers=headers_a,
        )
    ).json()
    cust = (
        await ac.post(
            f"/api/v1/organizations/{org_a_id}/erp/customers",
            json={"name": "Sterling Logistics", "email": "ap@sterling.example"},
            headers=headers_a,
        )
    ).json()
    proj = (
        await ac.post(
            f"/api/v1/organizations/{org_a_id}/projects",
            json={"name": "Sterling ERP Onboarding", "customer_id": cust["id"]},
            headers=headers_a,
        )
    ).json()
    await ac.post(
        f"/api/v1/organizations/{org_a_id}/tasks",
        json={
            "title": "Configure Sterling Billing Schedule",
            "project_id": proj["id"],
            "priority": "high",
        },
        headers=headers_a,
    )
    await ac.post(
        f"/api/v1/organizations/{org_a_id}/finance/invoices",
        json={
            "customer_id": cust["id"],
            "issue_date": date.today().isoformat(),
            "due_date": (date.today() + timedelta(days=14)).isoformat(),
            "status": "issued",
            "items": [
                {
                    "description": "Onboarding Retainer",
                    "quantity": "2.000",
                    "unit_price": "450.00",
                    "tax_rate_percent": "10.00",
                }
            ],
        },
        headers=headers_a,
    )

    # Ingest synthetic RAG doc -> retrieve -> update -> verify old gone & new hit -> delete
    doc = (
        await ac.post(
            f"/api/v1/organizations/{org_a_id}/ai/knowledge",
            json={
                "title": "Sterling Service Handbook",
                "content_text": "Standard dispatch latency is 48 hours for tier-two onboarding.",
            },
            headers=headers_a,
        )
    ).json()
    src_id = doc["id"]

    hits_v1 = (
        await ac.post(
            f"/api/v1/organizations/{org_a_id}/ai/rag/search",
            json={"query": "dispatch latency tier-two onboarding", "min_similarity": 0.05},
            headers=headers_a,
        )
    ).json()
    assert any(h["source_id"] == src_id and "48 hours" in h["content"] for h in hits_v1)

    upd = await ac.patch(
        f"/api/v1/organizations/{org_a_id}/ai/knowledge/{src_id}",
        json={
            "content_text": "Updated dispatch latency is 6 hours for priority escalation.",
        },
        headers=headers_a,
    )
    assert upd.status_code == 200
    assert upd.json()["version"] == 2

    old_hits = (
        await ac.post(
            f"/api/v1/organizations/{org_a_id}/ai/rag/search",
            json={"query": "48 hours tier-two", "min_similarity": 0.25},
            headers=headers_a,
        )
    ).json()
    assert all("48 hours" not in h["content"] for h in old_hits)

    new_hits = (
        await ac.post(
            f"/api/v1/organizations/{org_a_id}/ai/rag/search",
            json={"query": "priority escalation 6 hours", "min_similarity": 0.05},
            headers=headers_a,
        )
    ).json()
    assert any(h["source_id"] == src_id and "6 hours" in h["content"] for h in new_hits)

    # Cross-module query includes CRM, ERP, Finance (990.00), Project, Task, and RAG citation
    chat = await ac.post(
        f"/api/v1/organizations/{org_a_id}/ai/assistant/chat",
        json={
            "message": (
                "Give me lead, customer, project, task, unpaid invoice, "
                "and escalation latency details."
            )
        },
        headers=headers_a,
    )
    assert chat.status_code == 200, chat.text
    _sys, usr_prompt = llm_double.prompts[-1]
    assert lead["full_name"] in usr_prompt
    assert "Sterling Logistics" in usr_prompt
    assert "Sterling ERP Onboarding" in usr_prompt
    assert "Configure Sterling Billing Schedule" in usr_prompt
    assert "990.00" in usr_prompt
    assert "6 hours" in usr_prompt
    assert "999 minutes" not in usr_prompt

    cites = chat.json()["assistant_message"]["citations"]
    assert any(c["source_type"] == "document" and c["source_id"] == src_id for c in cites)
    assert any(
        c["source_type"] == "business_module" and c["module_or_collection"] == "finance"
        for c in cites
    )

    # Delete source -> immediate removal from search
    del_resp = await ac.delete(
        f"/api/v1/organizations/{org_a_id}/ai/knowledge/{src_id}",
        headers=headers_a,
    )
    assert del_resp.status_code == 204
    after_del = (
        await ac.post(
            f"/api/v1/organizations/{org_a_id}/ai/rag/search",
            json={"query": "priority escalation 6 hours", "min_similarity": 0.01},
            headers=headers_a,
        )
    ).json()
    assert all(h["source_id"] != src_id for h in after_del)


async def test_prompt08_streamable_http_mcp_and_agent_failure_isolation(
    p6_client: tuple[AsyncClient, Prompt06ScriptedLLM, object],  # noqa: F811
) -> None:
    """Verify controlled streamable_http MCP lifecycle, auth, SSRF, errors, and rollback."""
    ac, _llm, db_factory = p6_client
    org = await register_and_create_org(
        ac,
        email="p8-mcp@nbos.io",
        full_name="P8 MCP Admin",
        org_name="P8 MCP Org",
        org_slug="p8-mcp-org",
        enabled_modules=["tasks", "finance", "erp_core", "ai_assistant"],
    )
    org_id = str(org["organization"]["id"])  # type: ignore[index]
    headers: dict[str, str] = org["headers"]  # type: ignore[assignment]

    # Build a local controlled streamable_http FastMCP test server requiring Bearer auth
    expected_token = "nbos-local-test-mcp-bearer-2026"
    test_mcp = FastMCP("nbos-local-http-test-mcp", stateless_http=True, json_response=True)

    @test_mcp.tool()
    def check_shipment(tracking_id: str) -> dict[str, str]:
        """Return deterministic status for a test tracking identifier."""
        return {"tracking_id": tracking_id.strip().upper(), "state": "delivered"}

    @test_mcp.tool()
    def failing_tool(reason: str) -> str:
        """Raise an error to verify NBOS handles external MCP tool errors cleanly."""
        raise RuntimeError(f"Upstream test failure: {reason}")

    mcp_asgi = test_mcp.streamable_http_app()

    class BearerMiddleware(BaseHTTPMiddleware):
        async def dispatch(self, request: Request, call_next):  # type: ignore[no-untyped-def]
            auth = request.headers.get("authorization", "")
            if auth != f"Bearer {expected_token}":
                return JSONResponse({"error": "unauthorized"}, status_code=401)
            return await call_next(request)

    mcp_asgi.add_middleware(BearerMiddleware)

    port = _free_loopback_port()
    uv_config = uvicorn.Config(
        mcp_asgi,
        host="127.0.0.1",
        port=port,
        log_level="warning",
    )
    uv_server = uvicorn.Server(uv_config)
    server_task = asyncio.create_task(uv_server.serve())
    try:
        for _ in range(50):
            if uv_server.started:
                break
            await asyncio.sleep(0.05)
        assert uv_server.started, "Local controlled MCP test HTTP server failed to start."

        endpoint = f"http://127.0.0.1:{port}/mcp"

        # 1. SSRF default-deny blocks loopback without explicit allow_private_network=True
        blocked_ssrf = await ac.post(
            f"/api/v1/organizations/{org_id}/integrations/mcp",
            json={
                "name": "Loopback Blocked",
                "slug": "loopback-blocked",
                "transport": "streamable_http",
                "endpoint_url": endpoint,
                "allow_private_network": False,
            },
            headers=headers,
        )
        assert blocked_ssrf.status_code == 422

        # 2. Register with bad bearer secret -> discover fails cleanly as 502 mcp_auth_required
        srv_resp = await ac.post(
            f"/api/v1/organizations/{org_id}/integrations/mcp",
            json={
                "name": "Local Controlled HTTP MCP",
                "slug": "local-http-mcp",
                "transport": "streamable_http",
                "endpoint_url": endpoint,
                "auth_type": "bearer",
                "auth_secret": "wrong-bearer-token",
                "allow_private_network": True,
                "is_enabled": True,
            },
            headers=headers,
        )
        assert srv_resp.status_code == 201, srv_resp.text
        srv_id = srv_resp.json()["id"]
        assert "wrong-bearer-token" not in json.dumps(srv_resp.json())

        bad_disc = await ac.post(
            f"/api/v1/organizations/{org_id}/integrations/mcp/{srv_id}/discover",
            headers=headers,
        )
        assert bad_disc.status_code == 502
        assert bad_disc.json()["error"]["code"] == "mcp_auth_required"

        # 3. Rotate to valid bearer secret -> discover succeeds & tools default to disabled
        upd_srv = await ac.patch(
            f"/api/v1/organizations/{org_id}/integrations/mcp/{srv_id}",
            json={"auth_secret": expected_token},
            headers=headers,
        )
        assert upd_srv.status_code == 200

        ok_disc = await ac.post(
            f"/api/v1/organizations/{org_id}/integrations/mcp/{srv_id}/discover",
            headers=headers,
        )
        assert ok_disc.status_code == 200, ok_disc.text
        assert ok_disc.json()["status"] == "connected"
        tools = {t["tool_name"]: t for t in ok_disc.json()["tools"]}
        assert {"check_shipment", "failing_tool"} <= set(tools)
        assert all(not t["is_enabled"] for t in tools.values())

        # 4. Enable both tools, execute valid read tool & failing tool
        for tname in ("check_shipment", "failing_tool"):
            en = await ac.patch(
                f"/api/v1/organizations/{org_id}/integrations/mcp/{srv_id}/tools/{tools[tname]['id']}",
                json={"is_enabled": True, "required_permission": "integrations.manage"},
                headers=headers,
            )
            assert en.status_code == 200

        ok_exec = await ac.post(
            f"/api/v1/organizations/{org_id}/integrations/mcp/{srv_id}/tools/{tools['check_shipment']['id']}/execute",
            json={"arguments": {"tracking_id": "trk-100"}},
            headers=headers,
        )
        assert ok_exec.status_code == 200, ok_exec.text
        assert ok_exec.json()["status"] == "ok"
        assert "TRK-100" in ok_exec.json()["content"]

        err_exec = await ac.post(
            f"/api/v1/organizations/{org_id}/integrations/mcp/{srv_id}/tools/{tools['failing_tool']['id']}/execute",
            json={"arguments": {"reason": "timeout"}},
            headers=headers,
        )
        assert err_exec.status_code == 200
        assert err_exec.json()["status"] == "error"
    finally:
        uv_server.should_exit = True
        await server_task

    # 5. Stopping MCP server produces clean 502 mcp_connection_failed rather than 500
    down_exec = await ac.post(
        f"/api/v1/organizations/{org_id}/integrations/mcp/{srv_id}/tools/{tools['check_shipment']['id']}/execute",
        json={"arguments": {"tracking_id": "trk-200"}},
        headers=headers,
    )
    assert down_exec.status_code == 502
    assert down_exec.json()["error"]["code"] == "mcp_connection_failed"

    # Agent action failure isolation: invalid customer_id must not corrupt invoices
    bad_inv_prop = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/actions",
        json={
            "action_type": "create_draft_invoice",
            "arguments": {
                "customer_id": str(uuid.uuid4()),
                "due_date": (date.today() + timedelta(days=7)).isoformat(),
                "items": [
                    {"description": "Ghost item", "quantity": "1.000", "unit_price": "50.00"}
                ],
            },
            "preview_summary": "Draft invoice for nonexistent customer",
        },
        headers=headers,
    )
    assert bad_inv_prop.status_code == 201
    prop_id = bad_inv_prop.json()["id"]

    fail_approve = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/actions/{prop_id}/approve",
        headers=headers,
    )
    assert fail_approve.status_code == 422

    invs = (
        await ac.get(f"/api/v1/organizations/{org_id}/finance/invoices", headers=headers)
    ).json()
    assert invs["total"] == 0

    # Replay of failed proposal is blocked with 409 and audit event is persisted
    replay_fail = await ac.post(
        f"/api/v1/organizations/{org_id}/ai/actions/{prop_id}/approve",
        headers=headers,
    )
    assert replay_fail.status_code == 409

    async with db_factory() as db_sess:  # type: ignore[operator]
        prop_row = await db_sess.get(AIActionProposal, uuid.UUID(prop_id))
        assert prop_row is not None
        assert prop_row.status == "failed"
        audits = (
            await db_sess.execute(
                select(AuditEvent.action).where(
                    AuditEvent.organization_id == uuid.UUID(org_id),
                    AuditEvent.entity_id == prop_id,
                )
            )
        ).scalars().all()
        assert "ai.action.propose" in audits
        assert "ai.action.execute_failed" in audits
