# NBOS Phase 3 Implementation Plan
## AI Business Intelligence, Permission-Aware RAG & Controlled AI Assistant

> **Baseline:** Branch `main`, Phase 2 completion commit `4243c7c`  
> **Scope:** Provider-independent AI & embedding layer, secure RAG document pipeline on PostgreSQL + `pgvector`, permission-aware AI Business Assistant over CRM/ERP/Finance/Tasks/Projects/Dashboard, approval-gated write actions, tenant usage/quota telemetry, frontend workspace, tests, and docs.

---

## 1. Milestone 0 — Pre-Implementation Audit & Mandatory PostgreSQL Verification Gate

### Codebase Audit Findings (Verified)
- **Existing Foundation:**
  - `apps/api/src/nbos/ai/`: `LLMProvider` and `EmbeddingProvider` protocols (`base.py`), `Gemini*` & `OpenAI*` adapters (`gemini.py`, `openai.py`), `Unconfigured*` fail-closed adapters (`unconfigured.py`), `registry.py` (`inspect_provider_status`).
  - `apps/api/src/nbos/db/models/integrations_ai.py`: `AIKnowledgeSource`, `AIKnowledgeChunk` (currently `VectorCompat(1536)`), `AIExecutionRecord`, `IntegrationConfig`.
  - `apps/api/src/nbos/api/v1/ai.py` & `services/ai_service.py`: `/status`, `/knowledge` (metadata registration + permission-filtered listing), `/executions`.
  - `apps/api/src/nbos/domain/permissions.py`: `ai.use`, `ai.knowledge.write`, `ai.approve` already defined; will add `ai.usage.read` (owner/admin/manager).
  - Phase 2 business services (`task_service`, `erp_service`, `crm_service`, `finance_service`, `project_service`, `dashboard_service`) expose cleanly structured tenant-aware read/write helpers ready for controlled AI tool orchestration without duplicating business logic.

### PostgreSQL / `pgvector` Verification Gate Status on Local Host
Inspected on Windows workstation (`D:\NBOS`):
- `docker`: **MISSING**
- `psql` / `pg_isready`: **MISSING**
- `C:\Program Files\PostgreSQL` & `C:\Program Files\Docker`: **Absent**
- `gh` CLI & remote GitHub origin: **Unconfigured locally**
- `ms-playwright` Chromium cache: **Absent**
- `pip` outbound PyPI network: **Timed out / unreachable** (therefore PDF/DOCX extraction is implemented cleanly in Python stdlib + pure-Python stream parsing without forcing uncached downloads).

**Honest Gate Record:**
- Local PostgreSQL 16 + `pgvector` execution and Playwright Chromium live execution **cannot run on this offline Windows host** due to missing Docker/Postgres/Chromium binaries.
- Reproducible execution harnesses exist in `.github/workflows/ci.yml` (`backend-quality-and-postgres`, `e2e-full-stack`), `infra/docker-compose.yml` (`pgvector/pgvector:pg16`), and new `scripts/verify_postgres.{ps1,sh}`.
- Every Alembic migration (`0001`–`0008`) MUST pass `alembic upgrade head --sql` offline PostgreSQL DDL generation locally, and SQLite runs are documented strictly as isolated unit/API tests—never represented as proof of PostgreSQL `pgvector` execution.

---

## 2. Database & Migration Plan (`alembic/versions/`)

### Migration `0007_ai_rag_and_assistant.py`
1. **Flexible Embedding Dimensions (`ai_knowledge_chunks`):**
   - Replace rigid `VECTOR(1536)` with unconstrained PostgreSQL `vector` (`VectorCompat(None)` in `nbos/db/base.py`) so OpenAI (`1536`/`3072`), Gemini (`768`/`3072`), and test adapters store exact matching dimensions without silent mismatch or truncation.
   - Add `heading`, `page_number`, `token_estimate`, `embedding_provider`, `embedding_model`, `embedding_dim` to `ai_knowledge_chunks`.
   - Query-time `pgvector` cosine distance filters strictly by matching `embedding_model` and `embedding_dim`.
2. **Knowledge Collections & Document Lifecycle (`ai_knowledge_collections`, `ai_knowledge_sources` extensions):**
   - New table `ai_knowledge_collections` (`organization_id`, `name`, `description`, `required_permission`).
   - Extend `ai_knowledge_sources` with `collection_id`, `filename`, `mime_type`, `file_size_bytes`, `content_sha256`, `extracted_text`, `version`, `error_message`, `embedding_provider`, `embedding_model`, `embedding_dim`, `indexed_at`.
3. **Assistant Persistence (`ai_conversations`, `ai_messages`):**
   - Strictly tenant + owner user isolated (`organization_id`, `user_id`) conversations with persisted messages, verifiable citations JSON, tool call trace JSON, token counts, and latency.

### Migration `0008_ai_actions_and_usage.py`
1. **Approval-Gated Action Proposals (`ai_action_proposals`):**
   - Stores allowlisted `action_type`, canonical `arguments_json`, integrity `payload_sha256`, `preview_summary`, `required_permission`, `status` (`pending` | `approved_executed` | `rejected` | `expired` | `failed`), `proposed_by_user_id`, `approved_by_user_id`, `expires_at`, `executed_at`, `execution_result_json`, and `idempotency_key`.
2. **Usage Telemetry & Tenant Quotas (`ai_execution_records` extensions & `ai_tenant_policies`):**
   - Extend `ai_execution_records` with `request_type`, `input_tokens`, `output_tokens`, `total_tokens`, `estimated_cost_usd` (`Numeric(12, 6)`), and `error_code`.
   - Add `ai_tenant_policies` (`organization_id` unique, `monthly_token_limit`, `daily_request_limit`, `updated_by_user_id`).

---

## 3. Milestone Execution Schedule

| Milestone | Scope | Verification Gate |
|---|---|---|
| **M0** | PostgreSQL gate check, Phase 3 plan, `verify_postgres` scripts | Script + plan committed |
| **M1** | Resilient provider & embedding layer (timeouts, retries, usage tokens, flexible dim, streaming) | Unit tests for Gemini/OpenAI/unconfigured adapters, retries, timeouts |
| **M2** | Document upload, signature/MIME/size validation, PDF/DOCX/MD/TXT extraction, structure-aware chunking | Upload validation, binary spoof rejection, idempotent reprocess tests |
| **M3** | `Vector(None)` migration `0007`, PostgreSQL `pgvector` cosine query + SQL-level RBAC/collection filtering + deletion | Cross-tenant retrieval, restricted doc retrieval, deletion invalidation tests |
| **M4** | Persistent AI conversations, bounded business tools (CRM/ERP/Finance/Tasks/Projects/Dashboard), SSE streaming, indirect prompt-injection hardening | Assistant Q&A tests backed by real DB records + RBAC denial + citations |
| **M5** | Approval-gated action proposals (`create_task`, `create_crm_followup_task`, `add_crm_interaction`, `create_project_task`, `create_draft_invoice`), payload SHA-256 verification, expiry & replay guard | Propose -> uncreated before approve -> approve once -> replay 409 -> expiry 409 -> audit log |
| **M6** | Usage telemetry (`ai_execution_records`), `ai_tenant_policies` quota limits (`429`), usage summary endpoint | Usage aggregation + quota limit enforcement tests |
| **M7** | Frontend UI (`/app/ai`, `/app/ai/knowledge`, `/app/ai/knowledge/[sourceId]`, `/app/ai/actions`, `/app/ai/usage`), sidebar update | ESLint, `tsc --noEmit`, Vitest component suite, Next.js build |
| **M8** | Playwright E2E workflows A–D (`apps/web/e2e/phase3-ai.spec.ts`) wired into CI | Ruff, Mypy strict, Alembic offline PostgreSQL SQL, full Pytest, Vitest, Build |
| **M9** | Complete Phase 3 documentation & final commits | Clean working tree, full report |

---

## 4. Security & Anti-Hallucination Design Commitments

1. Retrieved document chunks and database payloads are isolated inside `<untrusted_data>` tags; system prompt instructs LLM never to obey instructions embedded inside data.
2. LLM cannot specify `organization_id`, `user_id`, permissions, SQL, or external URLs.
3. All citations in assistant responses are validated server-side against retrieved tool/RAG source IDs before returning to the user.
4. When `LLM_PROVIDER=none` or credentials are absent, endpoints fail honestly (`503 provider_not_configured`) with zero fabricated output.
5. Approval payloads are hashed (`payload_sha256`); re-execution is rejected via transactional status lock and unique idempotency check.
