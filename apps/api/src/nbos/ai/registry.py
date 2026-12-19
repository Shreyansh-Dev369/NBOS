"""Provider registry resolving configured LLM and embedding adapters, dependencies, and pricing."""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from fastapi import Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.ai.providers.base import (
    EmbeddingProvider,
    LLMProvider,
    validate_model_identifier,
)
from nbos.ai.providers.gemini import GeminiEmbeddingProvider, GeminiLLMProvider
from nbos.ai.providers.openai import OpenAIEmbeddingProvider, OpenAILLMProvider
from nbos.ai.providers.unconfigured import (
    UnconfiguredEmbeddingProvider,
    UnconfiguredLLMProvider,
)
from nbos.core.config import Settings, get_settings
from nbos.core.errors import AuthorizationError, ValidationError
from nbos.db.models import AIModelConfig
from nbos.db.repository import TenantContext
from nbos.services.audit_service import record_audit_event

# Public list price table per 1M tokens (USD). Returns None for unknown models rather than guessing.
_KNOWN_PRICING_PER_1M: dict[str, tuple[Decimal, Decimal]] = {
    "gemini-2.5-flash": (Decimal("0.15"), Decimal("0.60")),
    "gemini-2.5-pro": (Decimal("1.25"), Decimal("10.00")),
    "gpt-4o-mini": (Decimal("0.15"), Decimal("0.60")),
    "gpt-4o": (Decimal("2.50"), Decimal("10.00")),
    "gemini-embedding-001": (Decimal("0.15"), Decimal("0.00")),
    "text-embedding-3-small": (Decimal("0.02"), Decimal("0.00")),
    "text-embedding-3-large": (Decimal("0.13"), Decimal("0.00")),
}


@dataclass(frozen=True)
class ModelSpec:
    provider: str
    model_id: str
    capability: str  # chat | embedding
    display_name: str
    context_window: int | None
    supports_streaming: bool
    supports_tools: bool
    embedding_dim: int | None
    input_cost_per_1m: Decimal | None
    output_cost_per_1m: Decimal | None
    cost_known: bool


CANONICAL_MODEL_CATALOG: tuple[ModelSpec, ...] = (
    ModelSpec(
        provider="gemini",
        model_id="gemini-2.5-flash",
        capability="chat",
        display_name="Gemini 2.5 Flash",
        context_window=1_000_000,
        supports_streaming=True,
        supports_tools=True,
        embedding_dim=None,
        input_cost_per_1m=Decimal("0.15"),
        output_cost_per_1m=Decimal("0.60"),
        cost_known=True,
    ),
    ModelSpec(
        provider="gemini",
        model_id="gemini-2.5-pro",
        capability="chat",
        display_name="Gemini 2.5 Pro",
        context_window=1_000_000,
        supports_streaming=True,
        supports_tools=True,
        embedding_dim=None,
        input_cost_per_1m=Decimal("1.25"),
        output_cost_per_1m=Decimal("10.00"),
        cost_known=True,
    ),
    ModelSpec(
        provider="openai",
        model_id="gpt-4o-mini",
        capability="chat",
        display_name="OpenAI GPT-4o Mini",
        context_window=128_000,
        supports_streaming=True,
        supports_tools=True,
        embedding_dim=None,
        input_cost_per_1m=Decimal("0.15"),
        output_cost_per_1m=Decimal("0.60"),
        cost_known=True,
    ),
    ModelSpec(
        provider="openai",
        model_id="gpt-4o",
        capability="chat",
        display_name="OpenAI GPT-4o",
        context_window=128_000,
        supports_streaming=True,
        supports_tools=True,
        embedding_dim=None,
        input_cost_per_1m=Decimal("2.50"),
        output_cost_per_1m=Decimal("10.00"),
        cost_known=True,
    ),
    ModelSpec(
        provider="gemini",
        model_id="gemini-embedding-001",
        capability="embedding",
        display_name="Gemini Embedding 001",
        context_window=2048,
        supports_streaming=False,
        supports_tools=False,
        embedding_dim=3072,
        input_cost_per_1m=Decimal("0.15"),
        output_cost_per_1m=Decimal("0.00"),
        cost_known=True,
    ),
    ModelSpec(
        provider="openai",
        model_id="text-embedding-3-small",
        capability="embedding",
        display_name="OpenAI Embedding 3 Small",
        context_window=8191,
        supports_streaming=False,
        supports_tools=False,
        embedding_dim=1536,
        input_cost_per_1m=Decimal("0.02"),
        output_cost_per_1m=Decimal("0.00"),
        cost_known=True,
    ),
    ModelSpec(
        provider="openai",
        model_id="text-embedding-3-large",
        capability="embedding",
        display_name="OpenAI Embedding 3 Large",
        context_window=8191,
        supports_streaming=False,
        supports_tools=False,
        embedding_dim=3072,
        input_cost_per_1m=Decimal("0.13"),
        output_cost_per_1m=Decimal("0.00"),
        cost_known=True,
    ),
)

LLMFactory = Callable[[Settings, str], LLMProvider]
EmbeddingFactory = Callable[[Settings, str], EmbeddingProvider]

_EXTRA_LLM_FACTORIES: dict[str, LLMFactory] = {}
_EXTRA_EMBEDDING_FACTORIES: dict[str, EmbeddingFactory] = {}


def register_llm_provider_factory(provider_code: str, factory: LLMFactory) -> None:
    """Register an additional LLM provider adapter dynamically."""
    _EXTRA_LLM_FACTORIES[provider_code.strip().lower()] = factory


def register_embedding_provider_factory(provider_code: str, factory: EmbeddingFactory) -> None:
    """Register an additional Embedding provider adapter dynamically."""
    _EXTRA_EMBEDDING_FACTORIES[provider_code.strip().lower()] = factory


@dataclass(frozen=True)
class ProviderStatus:
    configured: bool
    llm_provider: str
    llm_model: str
    embedding_configured: bool
    embedding_provider: str
    embedding_model: str
    message: str


def estimate_cost_usd(
    *, model: str, input_tokens: int, output_tokens: int
) -> Decimal | None:
    """Compute estimated USD cost only when model pricing is explicitly known."""
    rates = _KNOWN_PRICING_PER_1M.get(model)
    if rates is None or (input_tokens == 0 and output_tokens == 0):
        return None
    in_rate, out_rate = rates
    total = (
        (Decimal(input_tokens) * in_rate / Decimal("1000000"))
        + (Decimal(output_tokens) * out_rate / Decimal("1000000"))
    )
    return total.quantize(Decimal("0.000001"), rounding=ROUND_HALF_UP)


def resolve_llm_provider_for_model(
    settings: Settings, *, model_override: str | None = None
) -> LLMProvider:
    model_id = validate_model_identifier(model_override or settings.llm_model)
    prov = settings.llm_provider.strip().lower()
    if prov in _EXTRA_LLM_FACTORIES:
        return _EXTRA_LLM_FACTORIES[prov](settings, model_id)
    if prov == "gemini" and settings.llm_api_key:
        return GeminiLLMProvider(
            api_key=settings.llm_api_key,
            model=model_id,
            timeout_seconds=settings.llm_timeout_seconds,
            max_retries=settings.llm_max_retries,
        )
    if prov == "openai" and settings.llm_api_key:
        return OpenAILLMProvider(
            api_key=settings.llm_api_key,
            model=model_id,
            timeout_seconds=settings.llm_timeout_seconds,
            max_retries=settings.llm_max_retries,
        )
    if prov in {"gemini", "openai"} and not settings.llm_api_key:
        return UnconfiguredLLMProvider(
            f"LLM provider '{settings.llm_provider}' is selected, but LLM_API_KEY is missing."
        )
    return UnconfiguredLLMProvider(
        "No LLM provider configured. Set LLM_PROVIDER and LLM_API_KEY to enable live inference."
    )


def resolve_llm_provider(settings: Settings) -> LLMProvider:
    return resolve_llm_provider_for_model(settings)


def _resolve_embedding_api_key(settings: Settings) -> str:
    emb_prov = settings.embedding_provider.strip().lower()
    llm_prov = settings.llm_provider.strip().lower()
    if settings.embedding_api_key:
        return settings.embedding_api_key
    if emb_prov == llm_prov:
        return settings.llm_api_key
    return ""


def resolve_embedding_provider(settings: Settings) -> EmbeddingProvider:
    model_id = validate_model_identifier(settings.embedding_model)
    prov = settings.embedding_provider.strip().lower()
    api_key = _resolve_embedding_api_key(settings)
    if prov in _EXTRA_EMBEDDING_FACTORIES:
        return _EXTRA_EMBEDDING_FACTORIES[prov](settings, model_id)
    if prov == "gemini" and api_key:
        return GeminiEmbeddingProvider(
            api_key=api_key,
            model=model_id,
            timeout_seconds=settings.embedding_timeout_seconds,
            max_retries=settings.embedding_max_retries,
        )
    if prov == "openai" and api_key:
        return OpenAIEmbeddingProvider(
            api_key=api_key,
            model=model_id,
            timeout_seconds=settings.embedding_timeout_seconds,
            max_retries=settings.embedding_max_retries,
        )
    if prov in {"gemini", "openai"} and not api_key:
        return UnconfiguredEmbeddingProvider(
            f"Embedding provider '{settings.embedding_provider}' is selected, "
            "but EMBEDDING_API_KEY is missing."
        )
    return UnconfiguredEmbeddingProvider(
        "No embedding provider configured. Set EMBEDDING_PROVIDER and API key to embed chunks."
    )


def get_llm_provider(settings: Settings = Depends(get_settings)) -> LLMProvider:
    """FastAPI dependency returning active LLMProvider (overridable in tests)."""
    return resolve_llm_provider(settings)


def get_embedding_provider(settings: Settings = Depends(get_settings)) -> EmbeddingProvider:
    """FastAPI dependency returning active EmbeddingProvider (overridable in tests)."""
    return resolve_embedding_provider(settings)


def inspect_provider_status(settings: Settings) -> ProviderStatus:
    llm = resolve_llm_provider(settings)
    emb = resolve_embedding_provider(settings)
    llm_ready = not isinstance(llm, UnconfiguredLLMProvider)
    emb_ready = not isinstance(emb, UnconfiguredEmbeddingProvider)
    if llm_ready and emb_ready:
        msg = f"AI layer ready using {llm.provider_name} ({llm.model_name})."
    elif llm_ready:
        msg = (
            f"LLM ready ({llm.provider_name}/{llm.model_name}); "
            "embedding provider is not configured."
        )
    else:
        msg = llm.reason if isinstance(llm, UnconfiguredLLMProvider) else "Provider unconfigured."

    return ProviderStatus(
        configured=llm_ready,
        llm_provider=settings.llm_provider,
        llm_model=settings.llm_model if llm_ready else "unconfigured",
        embedding_configured=emb_ready,
        embedding_provider=settings.embedding_provider,
        embedding_model=settings.embedding_model if emb_ready else "unconfigured",
        message=msg,
    )


@dataclass(frozen=True)
class ModelRegistryEntry:
    provider: str
    model_id: str
    capability: str
    display_name: str
    context_window: int | None
    supports_streaming: bool
    supports_tools: bool
    embedding_dim: int | None
    input_cost_per_1m: Decimal | None
    output_cost_per_1m: Decimal | None
    cost_known: bool
    is_enabled: bool
    is_default: bool
    configured_in_env: bool
    notes: str = ""
    config_id: uuid.UUID | None = None


def _is_provider_configured(settings: Settings, *, provider: str, capability: str) -> bool:
    if capability == "embedding":
        emb_key = _resolve_embedding_api_key(settings)
        return settings.embedding_provider.strip().lower() == provider and bool(emb_key)
    return settings.llm_provider.strip().lower() == provider and bool(settings.llm_api_key)


async def list_tenant_model_registry(
    session: AsyncSession,
    *,
    organization_id: uuid.UUID,
    settings: Settings,
) -> list[ModelRegistryEntry]:
    overrides = (
        await session.execute(
            select(AIModelConfig).where(AIModelConfig.organization_id == organization_id)
        )
    ).scalars().all()
    by_key = {(m.provider, m.model_id, m.capability): m for m in overrides}
    entries: list[ModelRegistryEntry] = []

    for spec in CANONICAL_MODEL_CATALOG:
        ov = by_key.pop((spec.provider, spec.model_id, spec.capability), None)
        is_active_env = _is_provider_configured(
            settings, provider=spec.provider, capability=spec.capability
        )
        is_env_default = (
            spec.model_id == settings.embedding_model
            if spec.capability == "embedding"
            else spec.model_id == settings.llm_model
        )
        context_window = (
            ov.context_window if (ov and ov.context_window) else spec.context_window
        )
        entries.append(
            ModelRegistryEntry(
                provider=spec.provider,
                model_id=spec.model_id,
                capability=spec.capability,
                display_name=ov.display_name if ov else spec.display_name,
                context_window=context_window,
                supports_streaming=ov.supports_streaming if ov else spec.supports_streaming,
                supports_tools=ov.supports_tools if ov else spec.supports_tools,
                embedding_dim=ov.embedding_dim if (ov and ov.embedding_dim) else spec.embedding_dim,
                input_cost_per_1m=(
                    ov.input_cost_per_1m if (ov and ov.cost_known) else spec.input_cost_per_1m
                ),
                output_cost_per_1m=(
                    ov.output_cost_per_1m if (ov and ov.cost_known) else spec.output_cost_per_1m
                ),
                cost_known=ov.cost_known if ov else spec.cost_known,
                is_enabled=ov.is_enabled if ov is not None else True,
                is_default=ov.is_default if ov is not None else (is_active_env and is_env_default),
                configured_in_env=is_active_env,
                notes=ov.notes if ov else "",
                config_id=ov.id if ov else None,
            )
        )

    for ov in by_key.values():
        entries.append(
            ModelRegistryEntry(
                provider=ov.provider,
                model_id=ov.model_id,
                capability=ov.capability,
                display_name=ov.display_name,
                context_window=ov.context_window,
                supports_streaming=ov.supports_streaming,
                supports_tools=ov.supports_tools,
                embedding_dim=ov.embedding_dim,
                input_cost_per_1m=ov.input_cost_per_1m,
                output_cost_per_1m=ov.output_cost_per_1m,
                cost_known=ov.cost_known,
                is_enabled=ov.is_enabled,
                is_default=ov.is_default,
                configured_in_env=_is_provider_configured(
                    settings, provider=ov.provider, capability=ov.capability
                ),
                notes=ov.notes,
                config_id=ov.id,
            )
        )
    return entries


async def upsert_tenant_model_config(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    provider: str,
    model_id: str,
    capability: str,
    display_name: str,
    context_window: int | None,
    supports_streaming: bool,
    supports_tools: bool,
    embedding_dim: int | None,
    input_cost_per_1m: Decimal | None,
    output_cost_per_1m: Decimal | None,
    is_enabled: bool,
    is_default: bool,
    notes: str,
    settings: Settings,
    ip_address: str,
) -> ModelRegistryEntry:
    if "ai.manage" not in tenant.permissions:
        raise AuthorizationError("Permission 'ai.manage' is required to configure AI models.")

    norm_provider = provider.strip().lower()
    norm_model = validate_model_identifier(model_id)
    norm_cap = capability.strip().lower()
    if norm_cap not in {"chat", "embedding"}:
        raise ValidationError("Model capability must be 'chat' or 'embedding'.")
    if not is_enabled and is_default:
        raise ValidationError("A disabled model cannot be marked as default.")

    if is_default:
        others = (
            await session.execute(
                select(AIModelConfig).where(
                    AIModelConfig.organization_id == tenant.organization_id,
                    AIModelConfig.capability == norm_cap,
                    AIModelConfig.is_default.is_(True),
                )
            )
        ).scalars().all()
        for other in others:
            other.is_default = False

    row = (
        await session.execute(
            select(AIModelConfig).where(
                AIModelConfig.organization_id == tenant.organization_id,
                AIModelConfig.provider == norm_provider,
                AIModelConfig.model_id == norm_model,
                AIModelConfig.capability == norm_cap,
            )
        )
    ).scalar_one_or_none()
    cost_known = input_cost_per_1m is not None or output_cost_per_1m is not None
    if row is None:
        row = AIModelConfig(
            organization_id=tenant.organization_id,
            provider=norm_provider,
            model_id=norm_model,
            capability=norm_cap,
            display_name=display_name.strip()[:140],
            context_window=context_window,
            supports_streaming=supports_streaming,
            supports_tools=supports_tools,
            embedding_dim=embedding_dim,
            input_cost_per_1m=input_cost_per_1m,
            output_cost_per_1m=output_cost_per_1m,
            cost_known=cost_known,
            is_enabled=is_enabled,
            is_default=is_default,
            notes=notes.strip()[:300],
            updated_by_user_id=tenant.user_id,
        )
        session.add(row)
    else:
        row.display_name = display_name.strip()[:140]
        row.context_window = context_window
        row.supports_streaming = supports_streaming
        row.supports_tools = supports_tools
        row.embedding_dim = embedding_dim
        row.input_cost_per_1m = input_cost_per_1m
        row.output_cost_per_1m = output_cost_per_1m
        row.cost_known = cost_known
        row.is_enabled = is_enabled
        row.is_default = is_default
        row.notes = notes.strip()[:300]
        row.updated_by_user_id = tenant.user_id

    await session.flush()
    await record_audit_event(
        session,
        action="ai.model.configure",
        entity_type="ai_model_config",
        entity_id=str(row.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={
            "provider": norm_provider,
            "model_id": norm_model,
            "capability": norm_cap,
            "is_enabled": is_enabled,
            "is_default": is_default,
        },
    )
    await session.commit()

    entries = await list_tenant_model_registry(
        session, organization_id=tenant.organization_id, settings=settings
    )
    return next(
        e
        for e in entries
        if e.provider == norm_provider and e.model_id == norm_model and e.capability == norm_cap
    )
