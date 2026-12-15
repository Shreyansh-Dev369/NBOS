"""Google Gemini REST API adapter via httpx (requires explicit LLM_API_KEY)."""

from __future__ import annotations

import httpx

from nbos.ai.providers.base import EmbeddingResponse, LLMResponse
from nbos.core.errors import AppError


class GeminiLLMProvider:
    provider_name = "gemini"

    def __init__(self, *, api_key: str, model: str) -> None:
        self._api_key = api_key
        self.model_name = model

    async def generate(self, *, system_prompt: str, user_prompt: str) -> LLMResponse:
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self.model_name}:generateContent"
        )
        payload = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        }
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                url,
                headers={"x-goog-api-key": self._api_key},
                json=payload,
            )
        if resp.status_code >= 400:
            raise AppError(
                code="llm_provider_error",
                message=f"Gemini provider returned HTTP {resp.status_code}.",
                status_code=502,
            )
        data = resp.json()
        candidates = data.get("candidates") or []
        parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
        text = "".join(str(part.get("text", "")) for part in parts).strip()
        return LLMResponse(provider=self.provider_name, model=self.model_name, content=text)


class GeminiEmbeddingProvider:
    provider_name = "gemini"

    def __init__(self, *, api_key: str, model: str) -> None:
        self._api_key = api_key
        self.model_name = model

    async def embed(self, *, texts: list[str]) -> EmbeddingResponse:
        vectors: list[list[float]] = []
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self.model_name}:embedContent"
        )
        async with httpx.AsyncClient(timeout=20.0) as client:
            for item in texts:
                resp = await client.post(
                    url,
                    headers={"x-goog-api-key": self._api_key},
                    json={"content": {"parts": [{"text": item}]}},
                )
                if resp.status_code >= 400:
                    raise AppError(
                        code="embedding_provider_error",
                        message=f"Gemini embedding returned HTTP {resp.status_code}.",
                        status_code=502,
                    )
                values = resp.json().get("embedding", {}).get("values", [])
                vectors.append([float(v) for v in values])
        return EmbeddingResponse(
            provider=self.provider_name,
            model=self.model_name,
            vectors=vectors,
        )
