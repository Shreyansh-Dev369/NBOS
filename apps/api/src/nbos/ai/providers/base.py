"""Provider-independent interfaces for LLM generation and vector embeddings."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class LLMResponse:
    provider: str
    model: str
    content: str
    finish_reason: str = "stop"


@dataclass(frozen=True)
class EmbeddingResponse:
    provider: str
    model: str
    vectors: list[list[float]]


class LLMProvider(Protocol):
    provider_name: str
    model_name: str

    async def generate(self, *, system_prompt: str, user_prompt: str) -> LLMResponse: ...


class EmbeddingProvider(Protocol):
    provider_name: str
    model_name: str

    async def embed(self, *, texts: list[str]) -> EmbeddingResponse: ...
