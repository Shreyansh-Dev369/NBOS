"""Module dependency validation, data preservation, and honest AI/integration tests."""

from __future__ import annotations

from decimal import Decimal

import httpx
import pytest
from httpx import AsyncClient
from tests.conftest import register_and_create_org

from nbos.ai.providers.base import LLMResponse
from nbos.ai.providers.gemini import GeminiEmbeddingProvider
from nbos.ai.providers.openai import OpenAILLMProvider
from nbos.ai.registry import estimate_cost_usd, inspect_provider_status, resolve_llm_provider
from nbos.core.config import Settings
from nbos.core.errors import AppError, ProviderNotConfiguredError


async def test_module_dependencies_and_data_preservation(client: AsyncClient) -> None:
    ctx = await register_and_create_org(
        client,
        email="ops@modular.io",
        full_name="Ops Owner",
        org_name="Modular Ops",
        org_slug="modular-ops",
    )
    org_id = ctx["organization"]["id"]  # type: ignore[index]
    headers = ctx["headers"]  # type: ignore[assignment]

    # Create a CRM record while CRM is enabled
    created = await client.post(
        f"/api/v1/organizations/{org_id}/records",
        json={"module_code": "crm", "record_type": "deal", "title": "Enterprise Deal"},
        headers=headers,  # type: ignore[arg-type]
    )
    assert created.status_code == 201
    record_id = created.json()["id"]

    # Cannot disable `tasks` while `crm` and `projects` depend on it
    dep_block = await client.put(
        f"/api/v1/organizations/{org_id}/modules/tasks",
        json={"enabled": False},
        headers=headers,  # type: ignore[arg-type]
    )
    assert dep_block.status_code == 409
    assert "crm" in dep_block.json()["error"]["details"]["enabled_dependents"]

    # Disable `crm` -> endpoints become inaccessible, but data is preserved
    disable_crm = await client.put(
        f"/api/v1/organizations/{org_id}/modules/crm",
        json={"enabled": False},
        headers=headers,  # type: ignore[arg-type]
    )
    assert disable_crm.status_code == 200
    assert disable_crm.json()["enabled"] is False

    blocked_get = await client.get(
        f"/api/v1/organizations/{org_id}/records/{record_id}",
        headers=headers,  # type: ignore[arg-type]
    )
    assert blocked_get.status_code == 403
    assert blocked_get.json()["error"]["code"] == "module_disabled"

    # Re-enable `crm` -> previously created record is still intact
    enable_crm = await client.put(
        f"/api/v1/organizations/{org_id}/modules/crm",
        json={"enabled": True},
        headers=headers,  # type: ignore[arg-type]
    )
    assert enable_crm.status_code == 200
    restored_get = await client.get(
        f"/api/v1/organizations/{org_id}/records/{record_id}",
        headers=headers,  # type: ignore[arg-type]
    )
    assert restored_get.status_code == 200
    assert restored_get.json()["title"] == "Enterprise Deal"


async def test_ai_provider_and_integrations_report_honest_unconfigured_state(
    client: AsyncClient,
) -> None:
    ctx = await register_and_create_org(
        client,
        email="ai@honest.io",
        full_name="AI Lead",
        org_name="Honest AI Org",
        org_slug="honest-ai-org",
    )
    org_id = ctx["organization"]["id"]  # type: ignore[index]
    headers = ctx["headers"]  # type: ignore[assignment]

    ai_status = await client.get(
        f"/api/v1/organizations/{org_id}/ai/status",
        headers=headers,  # type: ignore[arg-type]
    )
    assert ai_status.status_code == 200
    assert ai_status.json()["configured"] is False
    assert ai_status.json()["llm_model"] == "unconfigured"

    integrations = await client.get(
        f"/api/v1/organizations/{org_id}/integrations",
        headers=headers,  # type: ignore[arg-type]
    )
    assert integrations.status_code == 200
    items = integrations.json()
    assert len(items) >= 3
    assert all(item["status"] == "disconnected" for item in items)


async def test_provider_abstraction_never_fabricates_when_unconfigured() -> None:
    cfg = Settings(
        environment="test",
        jwt_secret_key="test-secret-key-with-more-than-thirty-two-characters",
        llm_provider="none",
        llm_api_key="",
    )
    status = inspect_provider_status(cfg)
    assert status.configured is False
    provider = resolve_llm_provider(cfg)
    with pytest.raises(ProviderNotConfiguredError):
        await provider.generate(system_prompt="sys", user_prompt="hello")


async def test_provider_protocol_accepts_controlled_test_double() -> None:
    class FakeLLM:
        provider_name = "test-double"
        model_name = "deterministic-v1"

        async def generate(self, *, system_prompt: str, user_prompt: str) -> LLMResponse:
            return LLMResponse(
                provider=self.provider_name,
                model=self.model_name,
                content=f"echo:{user_prompt}",
            )

    fake = FakeLLM()
    res = await fake.generate(system_prompt="sys", user_prompt="ping")
    assert res.content == "echo:ping"
    assert res.provider == "test-double"


async def test_provider_retry_timeout_secret_redaction_and_dim_validation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls = 0

    class MockResp:
        def __init__(self, status_code: int, body: dict[str, object]) -> None:
            self.status_code = status_code
            self._body = body

        def json(self) -> dict[str, object]:
            return self._body

    class FlakyClient:
        def __init__(self, *args: object, **kwargs: object) -> None:
            pass

        async def __aenter__(self) -> FlakyClient:
            return self

        async def __aexit__(self, *args: object) -> None:
            return None

        async def post(self, *args: object, **kwargs: object) -> MockResp:
            nonlocal calls
            calls += 1
            if calls == 1:
                return MockResp(503, {"error": "temporary overload"})
            return MockResp(
                200,
                {
                    "choices": [
                        {
                            "message": {"content": "Verified reply"},
                            "finish_reason": "stop",
                        }
                    ],
                    "usage": {"prompt_tokens": 120, "completion_tokens": 30, "total_tokens": 150},
                },
            )

    monkeypatch.setattr(httpx, "AsyncClient", FlakyClient)
    llm = OpenAILLMProvider(api_key="sk-secret-key-never-leak", model="gpt-4o-mini", max_retries=1)
    reply = await llm.generate(system_prompt="sys", user_prompt="hi")
    assert calls == 2
    assert reply.content == "Verified reply"
    assert reply.total_tokens == 150

    # Auth failure never exposes raw API key
    class AuthFailClient(FlakyClient):
        async def post(self, *args: object, **kwargs: object) -> MockResp:
            return MockResp(401, {"error": "bad key"})

    monkeypatch.setattr(httpx, "AsyncClient", AuthFailClient)
    with pytest.raises(AppError) as auth_err:
        await llm.generate(system_prompt="sys", user_prompt="hi")
    assert auth_err.value.code == "llm_provider_auth_failed"
    assert "sk-secret-key" not in auth_err.value.message

    # Timeout normalizes cleanly to 504 llm_provider_timeout
    class TimeoutClient(FlakyClient):
        async def post(self, *args: object, **kwargs: object) -> MockResp:
            raise httpx.ReadTimeout("timed out")

    monkeypatch.setattr(httpx, "AsyncClient", TimeoutClient)
    with pytest.raises(AppError) as timeout_err:
        await llm.generate(system_prompt="sys", user_prompt="hi")
    assert timeout_err.value.status_code == 504
    assert timeout_err.value.code == "llm_provider_timeout"

    # Embedding provider handles 768-dim and catches mismatched batch dimensions
    emb_idx = 0

    class MixedDimClient(FlakyClient):
        async def post(self, *args: object, **kwargs: object) -> MockResp:
            nonlocal emb_idx
            emb_idx += 1
            vec = [0.1] * (768 if emb_idx == 1 else 512)
            return MockResp(200, {"embedding": {"values": vec}})

    monkeypatch.setattr(httpx, "AsyncClient", MixedDimClient)
    gem_emb = GeminiEmbeddingProvider(api_key="gem-key", model="text-embedding-004")
    with pytest.raises(AppError) as dim_err:
        await gem_emb.embed(texts=["a", "b"])
    assert dim_err.value.code == "embedding_dimension_mismatch"

    assert estimate_cost_usd(
        model="gpt-4o-mini", input_tokens=1000, output_tokens=1000
    ) == Decimal("0.000750")
    assert (
        estimate_cost_usd(model="custom-unknown", input_tokens=500, output_tokens=500)
        is None
    )
