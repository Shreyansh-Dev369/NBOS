# NBOS AI Business Intelligence Architecture (Phase 3)

The NBOS AI Business Intelligence layer extends the FastAPI modular monolith without introducing unnecessary microservices or bypassing core tenant and RBAC invariants.

---

## 1. Layered Component Boundaries (`apps/api/src/nbos/`)

```text
  API Layer (api/v1/ai.py)
   ├── /status, /collections, /knowledge*, /rag/search
   ├── /conversations*, /assistant/chat, /assistant/chat/stream (SSE)
   └── /actions*, /executions, /usage, /policy
         │
         ▼
  Tenant & Module Enforcement (api/dependencies.py)
   └── require_module("ai_assistant") + require_permission("ai.*")
         │
         ├──► Provider & Embedding Layer (ai/providers/, ai/registry.py)
         │     ├── GeminiLLMProvider / GeminiEmbeddingProvider
         │     ├── OpenAILLMProvider / OpenAIEmbeddingProvider
         │     ├── UnconfiguredLLMProvider / UnconfiguredEmbeddingProvider (fail closed 503)
         │     └── Retry / Timeout / Secret-Safe Error Normalization (ai/providers/http_client.py)
         │
         ├──► RAG Pipeline (ai/ingestion.py, services/rag_service.py)
         │     └── Upload Signature Check -> Extraction -> Structure Chunking -> Embed -> pgvector
         │
         ├──► Orchestration & Read-Only Business Tools (services/ai_assistant_service.py, ai/tools.py)
         │     └── CRM / ERP / Finance / Tasks / Projects / Dashboard read-only service calls
         │
         ├──► Controlled Action Approvals (services/ai_action_service.py)
         │     └── Allowlist + Pydantic Validation -> SHA-256 Binding -> Approve & Execute -> Audit
         │
         └──► Usage & Quota Governance (services/ai_usage_service.py)
               └── Daily Request & Monthly Token Limits + Token/Cost Ledger (ai_execution_records)
```

---

## 2. Core Design Decisions

1. **Modular Monolith Service Reuse:** AI business-data tools invoke existing Phase 2 domain services (`crm_service`, `erp_service`, `finance_service`, `task_service`, `project_service`, `dashboard_service`) inside the active SQLAlchemy async transaction instead of maintaining a competing query engine.
2. **Dimensionless PostgreSQL `vector` Column (`0007_ai_rag_and_assistant`):** Migrated `ai_knowledge_chunks.embedding` from fixed `VECTOR(1536)` to unparameterized `vector` (`VectorCompat(None)`), storing `embedding_model` and `embedding_dim` per chunk and filtering query vectors to matching model/dimension cleanly.
3. **Fail-Closed Unconfigured State:** When `LLM_PROVIDER=none` or `LLM_API_KEY` is blank, chat endpoints return HTTP `503 provider_not_configured`; when `EMBEDDING_PROVIDER=none`, document ingestion stops honestly after text extraction and chunking (`chunked_unembedded`) rather than generating fake vectors.
4. **Private Conversation Persistence:** `ai_conversations` and `ai_messages` are indexed by `(organization_id, user_id, updated_at)` so users cannot read or delete another team member's conversations.
5. **Streaming Support via Server-Sent Events (SSE):** `/assistant/chat/stream` executes pre-flight rate limit, quota, and provider configuration checks prior to opening the SSE stream (`event: delta` chunks followed by verified `event: done` payload with citations and action proposals).
