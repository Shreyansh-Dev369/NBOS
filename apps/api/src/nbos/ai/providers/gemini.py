"""Google Gemini REST API adapters with timeouts, retries, usage tracking, and dim checks."""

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


def _gemini_endpoint(model_name: str, action: str) -> str:
    safe_model = validate_model_identifier(model_name)
    return f"https://generativelanguage.googleapis.com/v1beta/models/{safe_model}:{action}"


class GeminiLLMProvider:
    provider_name = "gemini"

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
        url = _gemini_endpoint(self.model_name, "generateContent")
        payload = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {"temperature": 0.2},
        }
        data = await post_json_with_retry(
            url=url,
            headers={"x-goog-api-key": self._api_key},
            payload=payload,
            provider_label="Gemini",
            timeout_seconds=self._timeout_seconds,
            max_retries=self._max_retries,
            error_code_prefix="llm_provider",
        )
        candidates = data.get("candidates") or []
        parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
        text = "".join(str(part.get("text", "")) for part in parts).strip()
        usage = data.get("usageMetadata") or {}
        in_tok = int(usage.get("promptTokenCount") or 0)
        out_tok = int(usage.get("candidatesTokenCount") or 0)
        tot_tok = int(usage.get("totalTokenCount") or (in_tok + out_tok))
        finish = str(candidates[0].get("finishReason", "stop")) if candidates else "stop"
        return LLMResponse(
            provider=self.provider_name,
            model=self.model_name,
            content=text,
            finish_reason=finish.lower(),
            input_tokens=in_tok,
            output_tokens=out_tok,
            total_tokens=tot_tok,
            raw_usage=usage if isinstance(usage, dict) else None,
        )

    async def stream_generate(
        self, *, system_prompt: str, user_prompt: str
    ) -> AsyncIterator[LLMStreamChunk]:
        url = _gemini_endpoint(self.model_name, "streamGenerateContent?alt=sse")
        payload = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {"temperature": 0.2},
        }
        chunks_text: list[str] = []
        in_tok = 0
        out_tok = 0
        tot_tok = 0
        finish = "stop"
        async for data in post_sse_json_stream(
            url=url,
            headers={"x-goog-api-key": self._api_key},
            payload=payload,
            provider_label="Gemini",
            timeout_seconds=self._timeout_seconds,
        ):
            candidates = data.get("candidates") or []
            parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
            delta = "".join(str(part.get("text", "")) for part in parts)
            if delta:
                chunks_text.append(delta)
                yield LLMStreamChunk(delta_text=delta)
            usage = data.get("usageMetadata") or {}
            if usage:
                in_tok = int(usage.get("promptTokenCount") or in_tok)
                out_tok = int(usage.get("candidatesTokenCount") or out_tok)
                tot_tok = int(usage.get("totalTokenCount") or (in_tok + out_tok))
            if candidates and candidates[0].get("finishReason"):
                finish = str(candidates[0]["finishReason"]).lower()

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


class GeminiEmbeddingProvider:
    provider_name = "gemini"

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
        vectors: list[list[float]] = []
        url = _gemini_endpoint(self.model_name, "embedContent")
        for item in texts:
            data = await post_json_with_retry(
                url=url,
                headers={"x-goog-api-key": self._api_key},
                payload={"content": {"parts": [{"text": item}]}},
                provider_label="Gemini Embedding",
                timeout_seconds=self._timeout_seconds,
                max_retries=self._max_retries,
                error_code_prefix="embedding_provider",
            )
            values = data.get("embedding", {}).get("values", [])
            vec = [float(v) for v in values]
            if not vec:
                raise AppError(
                    code="embedding_provider_error",
                    message="Gemini embedding returned an empty vector.",
                    status_code=502,
                )
            vectors.append(vec)

        dim = len(vectors[0])
        if any(len(v) != dim for v in vectors):
            raise AppError(
                code="embedding_dimension_mismatch",
                message="Gemini embedding returned inconsistent vector dimensions in batch.",
                status_code=502,
            )
        return EmbeddingResponse(
            provider=self.provider_name,
            model=self.model_name,
            vectors=vectors,
            dimension=dim,
        )
