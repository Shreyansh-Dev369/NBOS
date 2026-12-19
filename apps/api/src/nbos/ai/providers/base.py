"""Provider-independent interfaces for LLM generation and vector embeddings."""

from __future__ import annotations

import re
from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Any, Protocol

from nbos.core.errors import ValidationError

_MODEL_ID_RE = re.compile(r"^[A-Za-z0-9._:-]{2,120}$")


def validate_model_identifier(model_id: str) -> str:
    """Ensure model IDs are safe path/config identifiers without traversal or query syntax."""
    clean = model_id.strip()
    if ".." in clean or not _MODEL_ID_RE.fullmatch(clean):
        raise ValidationError(
            "Model identifier may only contain letters, digits, '.', '_', ':', and '-'."
        )
    return clean


@dataclass(frozen=True)
class LLMResponse:
    provider: str
    model: str
    content: str
    finish_reason: str = "stop"
    input_tokens: int = 0
    output_tokens: int = 0
    total_tokens: int = 0
    raw_usage: dict[str, Any] | None = None


@dataclass(frozen=True)
class LLMStreamChunk:
    delta_text: str
    done: bool = False
    response: LLMResponse | None = None


@dataclass(frozen=True)
class EmbeddingResponse:
    provider: str
    model: str
    vectors: list[list[float]]
    dimension: int = 0
    total_tokens: int = 0

    def __post_init__(self) -> None:
        if self.dimension == 0 and self.vectors:
            object.__setattr__(self, "dimension", len(self.vectors[0]))


class LLMProvider(Protocol):
    provider_name: str
    model_name: str

    async def generate(self, *, system_prompt: str, user_prompt: str) -> LLMResponse: ...


class StreamingLLMProvider(LLMProvider, Protocol):
    def stream_generate(
        self, *, system_prompt: str, user_prompt: str
    ) -> AsyncIterator[LLMStreamChunk]: ...


class EmbeddingProvider(Protocol):
    provider_name: str
    model_name: str

    async def embed(self, *, texts: list[str]) -> EmbeddingResponse: ...
