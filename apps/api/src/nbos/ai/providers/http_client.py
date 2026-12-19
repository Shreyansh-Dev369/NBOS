"""Shared HTTP retry, timeout, and error normalization helpers for AI adapters."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from typing import Any

import httpx

from nbos.ai.security import redact_secrets
from nbos.core.errors import AppError

_RETRYABLE_STATUS_CODES = frozenset({408, 429, 500, 502, 503, 504})


def _retry_delay_seconds(resp: Any, attempt: int) -> float:
    """Compute bounded retry delay, respecting numeric Retry-After headers when present."""
    headers = getattr(resp, "headers", None)
    raw_after = headers.get("retry-after") if headers else None
    if raw_after is not None:
        try:
            parsed = float(str(raw_after).strip())
            if parsed > 0:
                return min(parsed, 5.0)
        except ValueError:
            pass
    return float(0.2 * (2**attempt))


async def post_json_with_retry(
    *,
    url: str,
    headers: dict[str, str],
    payload: dict[str, Any],
    provider_label: str,
    timeout_seconds: float = 25.0,
    max_retries: int = 2,
    error_code_prefix: str = "llm_provider",
) -> dict[str, Any]:
    """Send JSON POST request with bounded retries and safe error normalization."""
    last_exc: Exception | None = None
    attempts = max(1, max_retries + 1)

    for attempt in range(attempts):
        try:
            async with httpx.AsyncClient(timeout=timeout_seconds) as client:
                resp = await client.post(url, headers=headers, json=payload)
        except httpx.TimeoutException as exc:
            last_exc = exc
            if attempt + 1 < attempts:
                await asyncio.sleep(0.2 * (2**attempt))
                continue
            raise AppError(
                code=f"{error_code_prefix}_timeout",
                message=f"{provider_label} request timed out after {timeout_seconds:.1f}s.",
                status_code=504,
            ) from exc
        except httpx.RequestError as exc:
            last_exc = exc
            if attempt + 1 < attempts:
                await asyncio.sleep(0.2 * (2**attempt))
                continue
            raise AppError(
                code=f"{error_code_prefix}_unavailable",
                message=f"{provider_label} network error while contacting upstream API.",
                status_code=502,
            ) from exc

        if resp.status_code in _RETRYABLE_STATUS_CODES and attempt + 1 < attempts:
            await asyncio.sleep(_retry_delay_seconds(resp, attempt))
            continue

        if resp.status_code == 429:
            raise AppError(
                code=f"{error_code_prefix}_rate_limited",
                message=f"{provider_label} rate limit reached upstream (HTTP 429).",
                status_code=429,
            )
        if resp.status_code in {401, 403}:
            raise AppError(
                code=f"{error_code_prefix}_auth_failed",
                message=(
                    f"{provider_label} rejected configured credentials (HTTP {resp.status_code})."
                ),
                status_code=502,
            )
        if resp.status_code >= 400:
            raise AppError(
                code=f"{error_code_prefix}_error",
                message=redact_secrets(f"{provider_label} returned HTTP {resp.status_code}."),
                status_code=502,
            )

        try:
            data = resp.json()
        except ValueError as exc:
            raise AppError(
                code=f"{error_code_prefix}_invalid_response",
                message=f"{provider_label} returned malformed JSON payload.",
                status_code=502,
            ) from exc
        if not isinstance(data, dict):
            raise AppError(
                code=f"{error_code_prefix}_invalid_response",
                message=f"{provider_label} returned non-object JSON payload.",
                status_code=502,
            )
        return data

    raise AppError(
        code=f"{error_code_prefix}_error",
        message=f"{provider_label} failed unexpectedly: {type(last_exc).__name__}.",
        status_code=502,
    )


async def post_sse_json_stream(
    *,
    url: str,
    headers: dict[str, str],
    payload: dict[str, Any],
    provider_label: str,
    timeout_seconds: float = 25.0,
) -> AsyncIterator[dict[str, Any]]:
    """Stream SSE JSON data events from upstream AI providers with safe error mapping."""
    try:
        async with (
            httpx.AsyncClient(timeout=timeout_seconds) as client,
            client.stream("POST", url, headers=headers, json=payload) as resp,
        ):
            if resp.status_code == 429:
                raise AppError(
                    code="llm_provider_rate_limited",
                    message=f"{provider_label} rate limit reached upstream (HTTP 429).",
                    status_code=429,
                )
            if resp.status_code in {401, 403}:
                raise AppError(
                    code="llm_provider_auth_failed",
                    message=(
                        f"{provider_label} rejected configured credentials "
                        f"(HTTP {resp.status_code})."
                    ),
                    status_code=502,
                )
            if resp.status_code >= 400:
                raise AppError(
                    code="llm_provider_error",
                    message=redact_secrets(
                        f"{provider_label} stream returned HTTP {resp.status_code}."
                    ),
                    status_code=502,
                )

            async for line in resp.aiter_lines():
                stripped = line.strip()
                if not stripped.startswith("data:"):
                    continue
                data_str = stripped[5:].strip()
                if not data_str or data_str == "[DONE]":
                    continue
                try:
                    parsed = json.loads(data_str)
                    if isinstance(parsed, dict):
                        yield parsed
                except json.JSONDecodeError:
                    continue
    except httpx.TimeoutException as exc:
        raise AppError(
            code="llm_provider_timeout",
            message=f"{provider_label} stream timed out after {timeout_seconds:.1f}s.",
            status_code=504,
        ) from exc
    except httpx.RequestError as exc:
        raise AppError(
            code="llm_provider_unavailable",
            message=f"{provider_label} network error while streaming from upstream API.",
            status_code=502,
        ) from exc
