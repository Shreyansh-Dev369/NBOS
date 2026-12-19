"""Central AI Provider Gateway: model allowlists, quotas, correlation IDs, telemetry."""

from __future__ import annotations

import logging
import time
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.ai.providers.base import LLMProvider, LLMResponse, LLMStreamChunk
from nbos.ai.providers.unconfigured import UnconfiguredLLMProvider
from nbos.core.config import Settings
from nbos.core.errors import AppError, ProviderNotConfiguredError, ValidationError
from nbos.core.logging import get_request_id
from nbos.core.rate_limit import rate_limiter
from nbos.db.models import AIModelConfig
from nbos.db.repository import TenantContext
from nbos.services.ai_usage_service import enforce_tenant_ai_quota, record_ai_execution

logger = logging.getLogger("nbos.ai.gateway")


@dataclass(frozen=True)
class GatewayExecutionResult:
    response: LLMResponse
    correlation_id: str
    latency_ms: int


async def _ensure_model_allowed(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
    provider_name: str,
    model_name: str,
    capability: str = "chat",
) -> None:
    cfg = (
        await session.execute(
            select(AIModelConfig).where(
                AIModelConfig.organization_id == organization_id,
                AIModelConfig.provider == provider_name,
                AIModelConfig.model_id == model_name,
                AIModelConfig.capability == capability,
            )
        )
    ).scalar_one_or_none()
    if cfg is not None and not cfg.is_enabled:
        raise ValidationError(
            f"Model '{provider_name}/{model_name}' is disabled by organization AI administration."
        )


def _new_correlation_id() -> str:
    req_id = get_request_id()
    suffix = uuid.uuid4().hex[:8]
    return f"{req_id}:{suffix}" if req_id else uuid.uuid4().hex


async def invoke_llm_gateway(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    llm_provider: LLMProvider,
    settings: Settings,
    request_type: str,
    action_type: str,
    prompt_summary: str,
    system_prompt: str,
    user_prompt: str,
    agent_code: str = "",
    workflow_run_id: uuid.UUID | None = None,
    approval_status: str = "not_required",
    metadata: dict[str, object] | None = None,
) -> GatewayExecutionResult:
    """Execute LLM call with rate limiting, quota enforcement, correlation tracing, telemetry."""
    if settings.rate_limit_enabled:
        rate_limiter.check(
            key=f"ai_chat:{tenant.organization_id}:{tenant.user_id}",
            limit=settings.ai_chat_rate_limit_per_minute,
            window_seconds=60,
        )

    await enforce_tenant_ai_quota(
        session,
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
    )

    if isinstance(llm_provider, UnconfiguredLLMProvider):
        raise ProviderNotConfiguredError(llm_provider.reason)

    await _ensure_model_allowed(
        session,
        organization_id=tenant.organization_id,
        provider_name=llm_provider.provider_name,
        model_name=llm_provider.model_name,
        capability="chat",
    )

    corr_id = _new_correlation_id()
    started = time.perf_counter()
    try:
        reply = await llm_provider.generate(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
        )
    except AppError as exc:
        latency_ms = int((time.perf_counter() - started) * 1000)
        logger.warning(
            "AI gateway error correlation_id=%s provider=%s model=%s code=%s",
            corr_id,
            llm_provider.provider_name,
            llm_provider.model_name,
            exc.code,
        )
        await record_ai_execution(
            session,
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            provider=llm_provider.provider_name,
            model=llm_provider.model_name,
            request_type=request_type,
            action_type=action_type,
            prompt_summary=prompt_summary,
            status="failed",
            error_code=exc.code,
            latency_ms=latency_ms,
            correlation_id=corr_id,
            agent_code=agent_code,
            workflow_run_id=workflow_run_id,
        )
        await session.commit()
        raise

    latency_ms = int((time.perf_counter() - started) * 1000)
    await record_ai_execution(
        session,
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        provider=reply.provider,
        model=reply.model,
        request_type=request_type,
        action_type=action_type,
        prompt_summary=prompt_summary,
        status="success",
        approval_status=approval_status,
        input_tokens=reply.input_tokens,
        output_tokens=reply.output_tokens,
        total_tokens=reply.total_tokens,
        latency_ms=latency_ms,
        correlation_id=corr_id,
        agent_code=agent_code,
        workflow_run_id=workflow_run_id,
        metadata=metadata,
    )
    return GatewayExecutionResult(
        response=reply,
        correlation_id=corr_id,
        latency_ms=latency_ms,
    )


async def stream_llm_chunks(
    *,
    llm_provider: LLMProvider,
    system_prompt: str,
    user_prompt: str,
) -> AsyncIterator[LLMStreamChunk]:
    """Stream deltas natively if adapter supports `stream_generate`, else stream completed text."""
    stream_fn = getattr(llm_provider, "stream_generate", None)
    if callable(stream_fn):
        async for chunk in stream_fn(system_prompt=system_prompt, user_prompt=user_prompt):
            yield chunk
        return

    reply = await llm_provider.generate(system_prompt=system_prompt, user_prompt=user_prompt)
    step = 48
    for idx in range(0, len(reply.content), step):
        yield LLMStreamChunk(delta_text=reply.content[idx : idx + step])
    yield LLMStreamChunk(delta_text="", done=True, response=reply)
