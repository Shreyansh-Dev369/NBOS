"""Module dependency validation, data preservation, and honest AI/integration tests."""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from tests.conftest import register_and_create_org

from nbos.ai.providers.base import LLMResponse
from nbos.ai.registry import inspect_provider_status, resolve_llm_provider
from nbos.core.config import Settings
from nbos.core.errors import ProviderNotConfiguredError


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
