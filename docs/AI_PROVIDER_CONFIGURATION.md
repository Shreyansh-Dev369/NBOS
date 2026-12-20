# NBOS AI Provider & Embedding Configuration

NBOS supports **Gemini** and **OpenAI** through provider-independent protocols (`LLMProvider`, `EmbeddingProvider`), plus an honest **Unconfigured** (`none`) mode for local development and CI without live API credentials.

---

## 1. Environment Variables (`.env.example`)

| Variable | Default | Description |
|---|---|---|
| `LLM_PROVIDER` | `none` | `none` \| `gemini` \| `openai` |
| `LLM_API_KEY` | `""` | Server-side provider API key (never exposed to browser) |
| `LLM_MODEL` | `gemini-2.5-flash` | Target chat model identifier |
| `LLM_TIMEOUT_SECONDS` | `25.0` | HTTP request timeout per attempt |
| `LLM_MAX_RETRIES` | `2` | Bounded retries for `408`/`429`/`5xx` and transient timeouts |
| `EMBEDDING_PROVIDER` | `none` | `none` \| `gemini` \| `openai` |
| `EMBEDDING_API_KEY` | `""` | Optional separate key (falls back to `LLM_API_KEY` when providers match) |
| `EMBEDDING_MODEL` | `gemini-embedding-001` | Embedding model (`gemini-embedding-001`, `text-embedding-3-small`, etc.) |
| `EMBEDDING_TIMEOUT_SECONDS` | `25.0` | HTTP request timeout per embedding call |
| `EMBEDDING_MAX_RETRIES` | `2` | Bounded retries for transient embedding failures |
| `AI_MAX_UPLOAD_BYTES` | `10485760` | Maximum RAG upload size in bytes (`10 MB`) |
| `AI_RAG_CHUNK_SIZE` | `1000` | Target characters per chunk |
| `AI_RAG_CHUNK_OVERLAP` | `180` | Overlap characters between consecutive chunks |
| `AI_RAG_TOP_K` | `5` | Default retrieved chunks per query |
| `AI_RAG_MIN_SIMILARITY` | `0.20` | Minimum cosine similarity filter |

---

## 2. Example Configurations

### Option A — Google Gemini
```env
LLM_PROVIDER=gemini
LLM_API_KEY=<your_gemini_api_key>
LLM_MODEL=gemini-2.5-flash
EMBEDDING_PROVIDER=gemini
EMBEDDING_MODEL=gemini-embedding-001
```

### Option B — OpenAI
```env
LLM_PROVIDER=openai
LLM_API_KEY=<your_openai_api_key>
LLM_MODEL=gpt-4o-mini
EMBEDDING_PROVIDER=openai
EMBEDDING_MODEL=text-embedding-3-small
```

### Option C — Offline / Unconfigured (Default Local & CI Mode)
```env
LLM_PROVIDER=none
EMBEDDING_PROVIDER=none
```
In unconfigured mode, `/api/v1/organizations/{org_id}/ai/status` reports `configured: false`, assistant chat endpoints return `503 provider_not_configured` without fabricating replies, and uploaded documents extract and chunk cleanly (`chunked_unembedded`) ready for reprocessing once embeddings are configured.
