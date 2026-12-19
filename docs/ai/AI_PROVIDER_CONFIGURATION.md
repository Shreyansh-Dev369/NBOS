# NBOS AI Provider & Model Registry Configuration

## 1. Environment Variables (Backend Only)

All provider credentials live exclusively in backend environment variables (loaded by `apps/api/src/nbos/core/config.py`) and are never transmitted to browser clients:

| Variable | Supported / Default Values | Purpose |
| --- | --- | --- |
| `LLM_PROVIDER` | `none` \| `gemini` \| `openai` (default `none`) | Primary server-side chat/reasoning provider adapter. |
| `LLM_API_KEY` | Secret API key (empty by default) | Credential for Gemini or OpenAI REST endpoint. |
| `LLM_MODEL` | e.g. `gemini-2.5-flash`, `gpt-4o-mini` | Default chat model identifier. |
| `LLM_TIMEOUT_SECONDS` | `25` | HTTP request timeout per provider request. |
| `LLM_MAX_RETRIES` | `2` | Bounded retry count on transient 429/5xx network errors. |
| `EMBEDDING_PROVIDER` | `none` \| `gemini` \| `openai` | Server-side embedding vector generator for RAG chunks & queries. |
| `EMBEDDING_API_KEY` | Secret API key (falls back to `LLM_API_KEY` only when `EMBEDDING_PROVIDER == LLM_PROVIDER`) | Embedding provider credential. |
| `EMBEDDING_MODEL` | e.g. `gemini-embedding-001`, `text-embedding-3-small` | Default embedding model (`text-embedding-004` was shut down Jan 2026). |
| `EMBEDDING_TIMEOUT_SECONDS` | `25` | Timeout for embedding API requests. |
| `EMBEDDING_MAX_RETRIES` | `2` | Transient retry count for embedding API. |
| `AI_MAX_UPLOAD_BYTES` | `10485760` (10 MB) | Maximum knowledge document upload size. |
| `AI_RAG_CHUNK_SIZE` | `1000` | Target character chunk window. |
| `AI_RAG_CHUNK_OVERLAP` | `180` | Chunk overlap window. |
| `AI_RAG_TOP_K` | `5` | Default retrieval hit limit. |
| `AI_RAG_MIN_SIMILARITY` | `0.20` | Minimum cosine similarity threshold. |
| `AI_CHAT_RATE_LIMIT_PER_MINUTE` | `30` | Per-user/tenant sliding-window rate limit for assistant requests. |

---

## 2. Explicit Unconfigured State vs. Per-Tenant Model Registry

1. When `LLM_PROVIDER=none` or `LLM_API_KEY` is empty, `GET /ai/status` returns `configured: false`, and live chat/agent endpoints return HTTP `503` cleanly with zero fabricated replies.
2. Administrators (`ai.manage`) can view and manage per-tenant model availability via `GET /ai/models` and `PUT /ai/models` (`AIModelConfig`):
   - Enable or disable specific chat or embedding models for their organization.
   - Select a tenant default model (within providers active on the server).
   - Inspect `cost_known` and pricing per 1M tokens — NBOS never fabricates USD spend for unpriced models (`cost_known=False`).
