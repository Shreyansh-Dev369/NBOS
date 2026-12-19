# NBOS Prompt 06 — Architecture Audit & Baseline Gap Analysis

**Baseline Date:** 2026-12-18  
**Repository:** `D:\NBOS`  
**Git Branch & HEAD:** `main` @ `1db3c08f916d5cd39c46935f5cad34e7fce291f2` (`feat(v1): implement project and task management workflows`)  
**Alembic Head at Audit:** `0011_project_task_v1_workflows`  

---

## 1. Classification of Existing Capabilities

### 1.1 Already Implemented and Verified
- **Modular Monolith & Multi-Tenancy (`apps/api/src/nbos/api/dependencies.py`, `db/repository.py`):**
  - Server-side `TenantContext` resolved solely from authenticated user JWT/session and active organization membership (`get_tenant_context`), carrying resolved RBAC `permissions` and `enabled_modules`. Frontend-supplied `organization_id` headers/body overrides are never trusted over path + verified membership.
  - Module enablement gate (`require_module("ai_assistant")`) returns `403 module_disabled` when an organization disables the module, while preserving records cleanly.
  - Immutable `audit_events` (`services/audit_service.py`) and deduplicated, permission-filtered in-app `notifications` (`services/notification_service.py`).
- **Provider Abstraction & Honest Unconfigured State (`apps/api/src/nbos/ai/providers/*`, `ai/registry.py`):**
  - Protocol interfaces `LLMProvider` and `EmbeddingProvider` decouple business services from vendor APIs.
  - `GeminiLLMProvider`, `GeminiEmbeddingProvider`, `OpenAILLMProvider`, and `OpenAIEmbeddingProvider` use `post_json_with_retry` (`ai/providers/http_client.py`) with timeouts, bounded exponential-backoff retries on `408`/`429`/`5xx`, and secret-safe `401`/`403` normalization.
  - `UnconfiguredLLMProvider` and `UnconfiguredEmbeddingProvider` fail closed with `503 provider_not_configured` (never fabricating LLM outputs or vectors).
- **RAG Storage & Permission-Aware Vector Retrieval (`ai/ingestion.py`, `services/rag_service.py`, `0007_ai_rag_and_assistant.py`):**
  - Dimensionless PostgreSQL `vector` column (`VectorCompat(None)`) supports arbitrary embedding models (`embedding_provider`, `embedding_model`, `embedding_dim`) alongside SQLite cosine fallback for offline unit tests.
  - Upload validation checks byte size (`AI_MAX_UPLOAD_BYTES`), extension allowlist (`.pdf`, `.docx`, `.md`, `.markdown`, `.txt`), MIME match, `%PDF-` / `PK\x03\x04` OOXML magic signatures, zip-bomb decompression cap (`25 MB`), DOCTYPE/ENTITY XML blocking, and NUL-byte checks.
  - `retrieve_authorized_chunks` enforces `organization_id`, `status = 'indexed'`, `AIKnowledgeSource.required_permission`, and `AIKnowledgeCollection.required_permission` in SQL **before** cosine distance ranking and `LIMIT`.
- **AI Business Assistant & Conversation Persistence (`services/ai_assistant_service.py`, `ai/tools.py`, `/app/ai`):**
  - Private per-user conversations (`ai_conversations` indexed by `(organization_id, user_id, updated_at)`), `<untrusted_data>` XML delimiters for indirect prompt-injection defense, deterministic server-computed domain context (`dashboard`, `crm`, `erp_core`, `finance`, `tasks`, `projects`), and citation links back to source documents/records.
- **Controlled Action Approval System (`services/ai_action_service.py`, `0008_ai_actions_and_usage.py`, `/app/ai/actions`):**
  - Allowlisted write actions (`create_task`, `create_crm_followup_task`, `add_crm_interaction`, `create_project_task`, `create_draft_invoice`), Pydantic argument validation, `payload_sha256` canonical digest binding, `idempotency_key` deduplication, 24h `expires_at`, human `ai.approve` check + target permission re-verification on execute, and `409 Conflict` replay blocking.
- **Usage Telemetry & Tenant Quotas (`services/ai_usage_service.py`, `/app/ai/usage`):**
  - `AIExecutionRecord` logs request/feature type, provider, model, token counts, known list-price cost estimates, status, latency, and errors; `AITenantPolicy` enforces 24h request caps and monthly token caps (`429 ai_quota_exceeded`).

### 1.2 Implemented but Incomplete
- **Model & Embedding Registry (`nbos/ai/registry.py`):** Only exposes a single global `.env` LLM/embedding tuple and hardcoded price dict (`_KNOWN_PRICING_PER_1M`). Lacks DB-backed tenant model configuration toggles, capability metadata (context window, streaming support, tool support, pricing status flag `cost_known`), extensible custom provider registration, and gateway correlation/latency diagnostics.
- **Gateway Streaming & Request Lifecycle (`services/ai_assistant_service.py`):** `/assistant/chat/stream` performs post-hoc chunk slicing over a synchronous `generate()` call rather than delegating to a provider-native `stream()` method when adapters support streaming.
- **RAG Knowledge Lifecycle & Retrieval (`services/rag_service.py`, `ai/ingestion.py`, `/app/ai/knowledge`):**
  - Missing persisted document version history (`ai_knowledge_document_versions` tracking chunk count/hash/embedding transitions across revisions).
  - Missing pasted-text UI form (`content_text` exists in `AIKnowledgeSourceCreate` schema but is absent from `/app/ai/knowledge`).
  - Missing SSRF-safe URL ingestion and explicit authorized NBOS business-record knowledge indexing.
  - Missing hybrid full-text + vector retrieval scoring, chunk near-duplicate suppression, retrieval diagnostics (query timing, candidate counts, model-mismatch counts), and collection deletion/editing controls.
  - Retrieval prompt instructions do not explicitly annotate whether pricing/model knowledge is absent vs retrieved.
- **Assistant Business Context (`ai/tools.py`):** Keyword-only domain selection (`select_relevant_domains`) cannot target specific named customers, deals, projects, tasks, or date ranges, and misses cross-entity details (CRM overdue follow-ups, milestone health, workload distribution, Customer 360 links).
- **Integrations UI & Storage (`api/v1/integrations.py`, `services/integration_service.py`, `/app/integrations`):** Only contains a read-only `GET /integrations` listing empty/placeholder rows plus a legacy knowledge registration form; contains zero MCP client logic, zero server CRUD, and zero connection testing.
- **Usage & Administration (`/app/ai/usage`):** Lacks usage breakdown by user and agent/workflow, lacks model registry administration UI, and policy input placeholders do not pre-fill saved numeric values into controlled inputs.

### 1.3 Missing (Required for Prompt 06)
1. **Model & Embedding Configuration Registry (`ai_model_configs`):** Central DB + code registry of models, capabilities, context windows, cost metadata, and tenant enable/disable controls (`GET/PUT /ai/models`), plus unified `AIGateway`.
2. **Controlled Agent Execution Engine (`ai_agents`, `ai_agent_runs`):** Specialist V1 agents (`business_intelligence`, `crm_assistant`, `project_operations`, read-only `finance_assistant`) with explicit tool allowlists, step/token/time bounds, run persistence, and `/app/ai/agents` UI.
3. **Provider-Independent Tool Registry (`ai/tool_registry.py` + `GET /ai/tools`):** Central metadata registry with Pydantic schemas, risk tiers (`read_only`, `low_risk_write`, `sensitive_write`, `high_impact`, `prohibited`), permission requirements, plus expanded safe write actions (`update_task`, `create_project`, `draft_customer_communication`).
4. **Genuine MCP Client Integration Layer (`mcp_servers`, `mcp_tools`, `mcp>=1.2.0` SDK):** Official Model Context Protocol client (`stdio`, `streamable_http`, `sse`), strict SSRF/DNS/scheme guards, server & tool allowlists, JSON Schema validation, output truncation, secret masking, honest lifecycle states (`not_configured` through `connected`/`connection_failed`/`auth_required`), admin endpoints, `/app/integrations` MCP UI, and verification against a real local Python `FastMCP` server.
5. **Event-Driven Workflow Automation Engine (`ai_workflows`, `ai_workflow_runs`):** Structured workflow definitions wired synchronously/transactionally into internal business service events (`lead.created`, `deal.won`, `invoice.created`, `invoice.overdue`, `payment.recorded`, `project.created`, `project.delayed`, `task.assigned`, `task.overdue`, `milestone.completed`), condition evaluator, safe action executor, idempotency, retry support, AI-assisted suggestion/explanation helper, and `/app/ai/workflows` UI.
6. **Dedicated AI Threat Model & Architecture Docs:** `docs/ai/NBOS_AI_ARCHITECTURE.md`, `docs/ai/NBOS_AI_SECURITY_THREAT_MODEL.md`, plus complete Prompt 06 module/QA docs (`docs/ai/*`, `docs/qa/prompt-06/`).

### 1.4 Architecturally Unsuitable & Requiring Modification
- **`ai/tools.py` hardcoded keyword dispatch (`select_relevant_domains`):** Works for broad overview prompts but cannot express agent tool allowlists, risk classifications, or MCP external tools cleanly. Refactor into a unified `ToolRegistry` queried by both `ai_assistant_service` (conversational copilot) and `agent_service` (specialist agents).
- **Direct HTTP calls in `registry.py` without `AIGateway` telemetry/rate context:** Wrap provider adapters in `AIGateway` carrying `request_id`/`correlation_id`, model registry resolution, true streaming generator fallback, and secret-redacted structured logging.
- **`integration_configs` vs MCP Server Model:** Existing `IntegrationConfig` tracks coarse non-MCP connector readiness (`provider_code`, `status`). Preserve `IntegrationConfig` for backward compatibility of `GET /integrations` while introducing explicit `MCPServerConfig` + `MCPToolEntry` tables and routes under `/integrations/mcp*` so MCP server lifecycles, capabilities, and discovered tool schemas remain strictly structured.
- **Role Permission Backfill Strategy:** Existing seeded organizations in PostgreSQL/SQLite created prior to adding Prompt 06 permissions (`ai.manage`, `ai.workflows.read`, `ai.workflows.manage`) will not receive new permissions automatically unless both `catalog_seed.ensure_catalog_seeded` (syncing missing system-role permissions) AND Alembic migration `0012` backfill system roles idempotently.

### 1.5 Blocked by Missing External Credentials or Infrastructure
- **Live Cloud LLM / Embedding Inference (`gemini` / `openai`):** Blocked locally when `LLM_API_KEY` / `EMBEDDING_API_KEY` are absent in `.env`. Verified via contract tests with injected protocol doubles (`ScriptedLLMProvider`, `DeterministicEmbeddingDouble`), HTTP retry error-path tests using mocked `httpx`, and genuine `503 provider_not_configured` end-to-end checks.
- **External Third-Party MCP Servers (e.g. remote SaaS SaaS endpoints):** Blocked when no external MCP server credentials exist. Verified end-to-end locally against a real local `FastMCP` server (`stdio` and loopback `streamable_http` explicitly opted in for local testing, with SSRF defaults verified active).
- **Live PostgreSQL 16 + pgvector Local Host Binary:** Local Windows workstation lacks `psql`/`docker`/PostgreSQL daemon; `.github/workflows/ci.yml` defines the `pgvector/pgvector:pg16` verification job, and offline PostgreSQL DDL will be validated via `alembic upgrade ...:head --sql`. Any local SQLite run will NOT be represented as live PostgreSQL proof.
