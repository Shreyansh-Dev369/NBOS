"""OpenAI REST API adapter via httpx (requires explicit LLM_API_KEY)."""

from __future__ import annotations

import httpx

from nbos.ai.providers.base import EmbeddingResponse, LLMResponse
from nbos.core.errors import AppError


class OpenAILLMProvider:
    provider_name = "openai"

    def __init__(self, *, api_key: str, model: str) -> None:
        self._api_key = api_key
        self.model_name = model

    async def generate(self, *, system_prompt: str, user_prompt: str) -> LLMResponse:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {self._api_key}"},
                json={
                    "model": self.model_name,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                },
            )
        if resp.status_code >= 400:
            raise AppError(
                code="llm_provider_error",
                message=f"OpenAI provider returned HTTP {resp.status_code}.",
                status_code=502,
            )
        data = resp.json()
        choices = data.get("choices") or []
        content = choices[0]["message"]["content"] if choices else ""
        return LLMResponse(
            provider=self.provider_name,
            model=self.model_name,
            content=str(content).strip(),
        )


class OpenAIEmbeddingProvider:
    provider_name = "openai"

    def __init__(self, *, api_key: str, model: str) -> None:
        self._api_key = api_key
        self.model_name = model

    async def embed(self, *, texts: list[str]) -> EmbeddingResponse:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                "https://api.openai.com/v1/embeddings",
                headers={"Authorization": f"Bearer {self._api_key}"},
                json={"model": self.model_name, "input": texts},
            )
        if resp.status_code >= 400:
            raise AppError(
                code="embedding_provider_error",
                message=f"OpenAI embedding returned HTTP {resp.status_code}.",
                status_code=502,
            )
        items = resp.json().get("data", [])
        vectors = [[float(v) for v in item["embedding"]] for item in items]
        return EmbeddingResponse(
            provider=self.provider_name,
            model=self.model_name,
            vectors=vectors,
        )
