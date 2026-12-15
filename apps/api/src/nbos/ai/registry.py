"""Provider registry resolving configured LLM and embedding adapters."""

from __future__ import annotations

from dataclasses import dataclass

from nbos.ai.providers.base import EmbeddingProvider, LLMProvider
from nbos.ai.providers.gemini import GeminiEmbeddingProvider, GeminiLLMProvider
from nbos.ai.providers.openai import OpenAIEmbeddingProvider, OpenAILLMProvider
from nbos.ai.providers.unconfigured import (
    UnconfiguredEmbeddingProvider,
    UnconfiguredLLMProvider,
)
from nbos.core.config import Settings


@dataclass(frozen=True)
class ProviderStatus:
    configured: bool
    llm_provider: str
    llm_model: str
    embedding_configured: bool
    embedding_provider: str
    embedding_model: str
    message: str


def resolve_llm_provider(settings: Settings) -> LLMProvider:
    if settings.llm_provider == "gemini" and settings.llm_api_key:
        return GeminiLLMProvider(api_key=settings.llm_api_key, model=settings.llm_model)
    if settings.llm_provider == "openai" and settings.llm_api_key:
        return OpenAILLMProvider(api_key=settings.llm_api_key, model=settings.llm_model)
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
        return GeminiEmbeddingProvider(api_key=api_key, model=settings.embedding_model)
    if settings.embedding_provider == "openai" and api_key:
        return OpenAIEmbeddingProvider(api_key=api_key, model=settings.embedding_model)
    return UnconfiguredEmbeddingProvider(
        "No embedding provider configured. Set EMBEDDING_PROVIDER and API key to embed chunks."
    )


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
