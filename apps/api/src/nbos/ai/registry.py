"""Provider registry resolving configured LLM and embedding adapters, dependencies, and pricing."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from fastapi import Depends

from nbos.ai.providers.base import EmbeddingProvider, LLMProvider
from nbos.ai.providers.gemini import GeminiEmbeddingProvider, GeminiLLMProvider
from nbos.ai.providers.openai import OpenAIEmbeddingProvider, OpenAILLMProvider
from nbos.ai.providers.unconfigured import (
    UnconfiguredEmbeddingProvider,
    UnconfiguredLLMProvider,
)
from nbos.core.config import Settings, get_settings

# Public list price table per 1M tokens (USD). Returns None for unknown models rather than guessing.
_KNOWN_PRICING_PER_1M: dict[str, tuple[Decimal, Decimal]] = {
    "gemini-2.5-flash": (Decimal("0.15"), Decimal("0.60")),
    "gemini-2.5-pro": (Decimal("1.25"), Decimal("10.00")),
    "gpt-4o-mini": (Decimal("0.15"), Decimal("0.60")),
    "gpt-4o": (Decimal("2.50"), Decimal("10.00")),
    "text-embedding-004": (Decimal("0.00"), Decimal("0.00")),
    "text-embedding-3-small": (Decimal("0.02"), Decimal("0.00")),
    "text-embedding-3-large": (Decimal("0.13"), Decimal("0.00")),
}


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


def resolve_llm_provider(settings: Settings) -> LLMProvider:
    if settings.llm_provider == "gemini" and settings.llm_api_key:
        return GeminiLLMProvider(
            api_key=settings.llm_api_key,
            model=settings.llm_model,
            timeout_seconds=settings.llm_timeout_seconds,
            max_retries=settings.llm_max_retries,
        )
    if settings.llm_provider == "openai" and settings.llm_api_key:
        return OpenAILLMProvider(
            api_key=settings.llm_api_key,
            model=settings.llm_model,
            timeout_seconds=settings.llm_timeout_seconds,
            max_retries=settings.llm_max_retries,
        )
    if settings.llm_provider in {"gemini", "openai"} and not settings.llm_api_key:
        return UnconfiguredLLMProvider(
            f"LLM provider '{settings.llm_provider}' is selected, but LLM_API_KEY is missing."
        )
    return UnconfiguredLLMProvider(
        "No LLM provider configured. Set LLM_PROVIDER and LLM_API_KEY to enable live inference."
    )


def resolve_embedding_provider(settings: Settings) -> EmbeddingProvider:
    api_key = settings.embedding_api_key or settings.llm_api_key
    if settings.embedding_provider == "gemini" and api_key:
        return GeminiEmbeddingProvider(
            api_key=api_key,
            model=settings.embedding_model,
            timeout_seconds=settings.embedding_timeout_seconds,
            max_retries=settings.embedding_max_retries,
        )
    if settings.embedding_provider == "openai" and api_key:
        return OpenAIEmbeddingProvider(
            api_key=api_key,
            model=settings.embedding_model,
            timeout_seconds=settings.embedding_timeout_seconds,
            max_retries=settings.embedding_max_retries,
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
