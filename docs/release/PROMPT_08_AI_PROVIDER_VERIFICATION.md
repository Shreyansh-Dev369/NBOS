# PROMPT 08 — AI PROVIDER, RAG, MCP & AGENT VERIFICATION

**Verification Date:** 2026-12-19  
**Provider Live Calls Status:** **BLOCKED** (No valid external API credentials available locally)  
**Provider-Independent Gateway, RAG, Agent & MCP Security Status:** **PASS** (verified on live PostgreSQL 16.16 + `pgvector` 1.0.0)

---

## 1. Official Provider Documentation Audit & Fixes Applied

Reviewed current official documentation for Gemini and OpenAI chat and embedding APIs:

1. **Google Gemini Embeddings Deprecation Fix (`text-embedding-004` -> `gemini-embedding-001`):**
   - Official Google AI documentation confirms `text-embedding-004` was deprecated and **shut down on January 14, 2026** (returning HTTP 404 Not Found).
   - Replaced `text-embedding-004` with **`gemini-embedding-001`** (3072d default with Matryoshka/MRL scaling to 768 / 1536 / 3072; `$0.15 / 1M` input tokens) across:
     - `apps/api/src/nbos/core/config.py`
     - `apps/api/src/nbos/ai/registry.py` (`CANONICAL_MODEL_CATALOG` and `_KNOWN_PRICING_PER_1M`)
     - `.env.example`
     - `infra/docker-compose.yml`
     - `docs/ai/AI_PROVIDER_CONFIGURATION.md` (also aligned permission name to `ai.manage`)
     - `docs/release/NBOS_V1_DEPLOYMENT_GUIDE.md`

2. **Server-Side Adapter, Registry & Timeout/Retry Hardening:**
   - `apps/api/src/nbos/ai/registry.py`: Restricted `_resolve_embedding_api_key` so `llm_api_key` fallback applies **only** when `embedding_provider == llm_provider` (preventing accidental cross-provider key leakage); added `validate_model_identifier(embedding_model)` inside `resolve_embedding_provider`.
   - `apps/api/src/nbos/ai/providers/openai.py`: Enforced `validate_model_identifier(model)` in both `OpenAIChatProvider` and `OpenAIEmbeddingProvider` constructors.
   - `apps/api/src/nbos/ai/providers/http_client.py`: Bounded HTTP `Retry-After` sleep wait to at most `5.0s`, normalized malformed JSON `ValueError` responses into structured `502 *_invalid_response`, and applied `redact_secrets()` to SSE streaming error paths.
   - `scripts/validate_env.py`: Enforced explicit `EMBEDDING_PROVIDER` / `EMBEDDING_API_KEY` (or matching-provider `LLM_API_KEY`) validation alongside `COOKIE_SECURE=true` in `staging`/`production`.

---

## 2. Live Credential Probe & Blocker Status

Checked local environment variables (`LLM_PROVIDER`, `LLM_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `EMBEDDING_PROVIDER`, `EMBEDDING_API_KEY`, `OPENAI_API_KEY`):

- `LLM_PROVIDER`, `LLM_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `EMBEDDING_PROVIDER`, and `EMBEDDING_API_KEY` are **UNSET**.
- User-level `OPENAI_API_KEY` (`len=32`, prefix `sk-`) was probed server-side against `GET https://api.openai.com/v1/models` and returned **HTTP `401`** (`invalid_api_key`).
- **Conclusion:** Live external HTTP requests to Gemini or OpenAI chat and embedding endpoints are **BLOCKED** pending valid customer/operator API keys. No fake responses or fabricated credentials were substituted.

### Exact Configuration Instructions to Unblock Live AI Providers

```env
# Example: Gemini server-side activation
LLM_PROVIDER=gemini
LLM_API_KEY=<valid-gemini-api-key>
LLM_MODEL=gemini-2.5-flash
EMBEDDING_PROVIDER=gemini
EMBEDDING_API_KEY=<valid-gemini-api-key>
EMBEDDING_MODEL=gemini-embedding-001
```

Or run the protected GitHub Actions workflow `.github/workflows/live-ai-smoke.yml` via `workflow_dispatch` after configuring `GEMINI_API_KEY` or `OPENAI_API_KEY` in GitHub Actions Secrets.

---

## 3. Provider-Independent Gateway, RAG, Agent & MCP Verification (PostgreSQL 16)

All non-credential checks executed and passed inside the **53-test live PostgreSQL 16 `pytest` run** (`task-349`):

- **Honest Unconfigured Behavior:** `test_unconfigured_llm_fails_honestly_with_503`, `test_prompt07_unconfigured_ai_honestly_reports_unavailable`, and `test_ai_provider_and_integrations_report_honest_unconfigured_state` verified `503` error reporting and zero hallucinated content when `LLM_PROVIDER=none` / `EMBEDDING_PROVIDER=none`.
- **Provider Hardening Tests (`tests/test_prompt08_providers_and_workflows.py` & `tests/test_modules_and_ai.py`):**
  - Cross-provider key isolation (`_resolve_embedding_api_key`)
  - Malformed JSON normalization to `502`
  - Bounded `Retry-After` capping
  - Secret redaction (`redact_secrets`) and timeout/rate-limit handling via ASGI/httpx mocks
  - `validate_env.py` failure and staging guard verification
- **RAG Business Workflows & Data Lifecycle:**
  - Verified permission-aware retrieval, cross-module business context grounding, citation accuracy, cross-tenant strict isolation, and chunk cleanup on source update, re-indexing, and deletion (`test_ai_rag.py`, `test_prompt06_ai_intelligence.py`, `test_prompt08_providers_and_workflows.py`).
  - Note: Real semantic vector recall quality with live vendor embeddings remains unverified until the external API key blocker is resolved.
- **Controlled AI Actions & Agents:**
  - Verified read-only vs sensitive write approvals, exact SHA-256 payload binding, expiry handling, duplicate execution blocking (`409`), failed `create_draft_invoice` transaction isolation/rollback (`422`, `status == "failed"`), and audit persistence (`test_ai_assistant_actions_usage.py`, `test_prompt06_ai_intelligence.py`, `test_prompt08_providers_and_workflows.py`).
- **MCP Protocol & Security Fixes (`apps/api/src/nbos/ai/mcp_client.py`):**
  - **Bug Fixed:** `_classify_mcp_exception` failed to unwrap `anyio` `ExceptionGroup` sub-exceptions, misclassifying HTTP `401`/`403` from `streamable_http` MCP servers as `mcp_connection_failed`. Added recursive `_iter_leaf_exceptions()` so auth errors cleanly return `502 mcp_auth_required`.
  - Verified against a **local controlled `FastMCP(stateless_http=True, json_response=True)` `streamable_http` test server** (plus ASGI test transport in `test_prompt06_ai_intelligence.py`): tool discovery, schema validation, Bearer auth (`401 -> 200`), SSRF internal IP blocking, tool allowlisting, tool error isolation (`status == "error"`), and stopped-server failure (`502`). *(Note: This verifies protocol/security behavior against a local controlled MCP test server, not a third-party SaaS MCP endpoint.)*
