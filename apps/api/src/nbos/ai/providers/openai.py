"""OpenAI REST API adapters with timeouts, retries, usage accounting, and dimension checks."""

from __future__ import annotations

from collections.abc import AsyncIterator

from nbos.ai.providers.base import (
    EmbeddingResponse,
    LLMResponse,
    LLMStreamChunk,
    validate_model_identifier,
)
from nbos.ai.providers.http_client import post_json_with_retry, post_sse_json_stream
from nbos.core.errors import AppError


class OpenAILLMProvider:
    provider_name = "openai"

    def __init__(
        self,
        *,
        api_key: str,
        model: str,
        timeout_seconds: float = 25.0,
        max_retries: int = 2,
    ) -> None:
        self._api_key = api_key
        self.model_name = validate_model_identifier(model)
        self._timeout_seconds = timeout_seconds
        self._max_retries = max_retries

    async def generate(self, *, system_prompt: str, user_prompt: str) -> LLMResponse:
        data = await post_json_with_retry(
            url="https://api.openai.com/v1/chat/completions",
            headers={"Authorization": f"Bearer {self._api_key}"},
            payload={
                "model": self.model_name,
                "temperature": 0.2,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            },
            provider_label="OpenAI",
            timeout_seconds=self._timeout_seconds,
            max_retries=self._max_retries,
            error_code_prefix="llm_provider",
        )
        choices = data.get("choices") or []
        content = choices[0]["message"]["content"] if choices else ""
        finish = str(choices[0].get("finish_reason", "stop")) if choices else "stop"
        usage = data.get("usage") or {}
        in_tok = int(usage.get("prompt_tokens") or 0)
        out_tok = int(usage.get("completion_tokens") or 0)
        tot_tok = int(usage.get("total_tokens") or (in_tok + out_tok))
        return LLMResponse(
            provider=self.provider_name,
            model=self.model_name,
            content=str(content).strip(),
            finish_reason=finish,
            input_tokens=in_tok,
            output_tokens=out_tok,
            total_tokens=tot_tok,
            raw_usage=usage if isinstance(usage, dict) else None,
        )

    async def stream_generate(
        self, *, system_prompt: str, user_prompt: str
    ) -> AsyncIterator[LLMStreamChunk]:
        chunks_text: list[str] = []
        in_tok = 0
        out_tok = 0
        tot_tok = 0
        finish = "stop"
        async for data in post_sse_json_stream(
            url="https://api.openai.com/v1/chat/completions",
            headers={"Authorization": f"Bearer {self._api_key}"},
            payload={
                "model": self.model_name,
                "temperature": 0.2,
                "stream": True,
                "stream_options": {"include_usage": True},
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            },
            provider_label="OpenAI",
            timeout_seconds=self._timeout_seconds,
        ):
            choices = data.get("choices") or []
            if choices:
                delta_obj = choices[0].get("delta") or {}
                delta = str(delta_obj.get("content") or "")
                if delta:
                    chunks_text.append(delta)
                    yield LLMStreamChunk(delta_text=delta)
                if choices[0].get("finish_reason"):
                    finish = str(choices[0]["finish_reason"])
            usage = data.get("usage") or {}
            if usage:
                in_tok = int(usage.get("prompt_tokens") or in_tok)
                out_tok = int(usage.get("completion_tokens") or out_tok)
                tot_tok = int(usage.get("total_tokens") or (in_tok + out_tok))

        yield LLMStreamChunk(
            delta_text="",
            done=True,
            response=LLMResponse(
                provider=self.provider_name,
                model=self.model_name,
                content="".join(chunks_text).strip(),
                finish_reason=finish,
                input_tokens=in_tok,
                output_tokens=out_tok,
                total_tokens=tot_tok,
            ),
        )


class OpenAIEmbeddingProvider:
    provider_name = "openai"

    def __init__(
        self,
        *,
        api_key: str,
        model: str,
        timeout_seconds: float = 25.0,
        max_retries: int = 2,
    ) -> None:
        self._api_key = api_key
        self.model_name = validate_model_identifier(model)
        self._timeout_seconds = timeout_seconds
        self._max_retries = max_retries

    async def embed(self, *, texts: list[str]) -> EmbeddingResponse:
        if not texts:
            return EmbeddingResponse(
                provider=self.provider_name, model=self.model_name, vectors=[], dimension=0
            )
        data = await post_json_with_retry(
            url="https://api.openai.com/v1/embeddings",
            headers={"Authorization": f"Bearer {self._api_key}"},
            payload={"model": self.model_name, "input": texts},
            provider_label="OpenAI Embedding",
            timeout_seconds=self._timeout_seconds,
            max_retries=self._max_retries,
            error_code_prefix="embedding_provider",
        )
        items = data.get("data", [])
        vectors = [[float(v) for v in item["embedding"]] for item in items]
        if len(vectors) != len(texts) or any(not v for v in vectors):
            raise AppError(
                code="embedding_provider_error",
                message="OpenAI embedding returned incomplete vectors for batch.",
                status_code=502,
            )
        dim = len(vectors[0])
        if any(len(v) != dim for v in vectors):
            raise AppError(
                code="embedding_dimension_mismatch",
                message="OpenAI embedding returned inconsistent vector dimensions in batch.",
                status_code=502,
            )
        usage = data.get("usage") or {}
        tot_tok = int(usage.get("total_tokens") or usage.get("prompt_tokens") or 0)
        return EmbeddingResponse(
            provider=self.provider_name,
            model=self.model_name,
            vectors=vectors,
            dimension=dim,
            total_tokens=tot_tok,
        )
