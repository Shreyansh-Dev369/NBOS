"""Honest unconfigured provider implementation that never fabricates AI output."""

from __future__ import annotations

from nbos.ai.providers.base import EmbeddingResponse, LLMResponse
from nbos.core.errors import ProviderNotConfiguredError


class UnconfiguredLLMProvider:
    provider_name = "none"
    model_name = "unconfigured"

    def __init__(self, reason: str = "No LLM provider is configured.") -> None:
        self.reason = reason

    async def generate(self, *, system_prompt: str, user_prompt: str) -> LLMResponse:
        raise ProviderNotConfiguredError(self.reason)


class UnconfiguredEmbeddingProvider:
    provider_name = "none"
    model_name = "unconfigured"

    def __init__(self, reason: str = "No embedding provider is configured.") -> None:
        self.reason = reason

    async def embed(self, *, texts: list[str]) -> EmbeddingResponse:
        raise ProviderNotConfiguredError(self.reason)
