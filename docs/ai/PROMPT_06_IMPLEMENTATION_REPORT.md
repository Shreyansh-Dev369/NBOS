# NBOS Version 1 — Prompt 06 Implementation Report

**Starting Baseline Commit:** `1db3c08f916d5cd39c46935f5cad34e7fce291f2` (`feat(v1): implement project and task management workflows`)  
**Alembic Migration Added:** `0012_prompt06_ai_intelligence` (revises `0011_project_task_v1_workflows`)  
**Backend Stack Extension:** `mcp>=1.2.0,<2` (`mcp==1.30.0`, `cryptography==51.0.1`, `jsonschema==4.26.0`)

---

## 1. Summary of Implemented Architecture

Prompt 06 integrates the complete NBOS AI Intelligence Layer inside the existing modular FastAPI + PostgreSQL/`pgvector` + Next.js monolith without duplicating tenants, user identities, RBAC permissions, or domain services:

1. **AI Provider Gateway & Model Registry (`src/nbos/ai/gateway.py`, `registry.py`, `providers/*`):**
   - Extends `LLMProvider` and `EmbeddingProvider` with native SSE streaming hooks (`stream_generate`, `post_sse_json_stream`), timeouts, transient retries, correlation IDs, per-tenant model toggles (`GET/PUT /ai/models`), capability metadata (`context_window`, `supports_streaming`, `supports_tools`, `embedding_dim`, `cost_known`), and fail-closed `503 provider_not_configured` handling when credentials are absent.
2. **Tenant-Isolated RAG Knowledge System (`src/nbos/services/rag_service.py`, `ai/ingestion.py`, `ai/security.py`):**
   - Supports file uploads, pasted text (`POST /ai/knowledge`), SSRF-blocked public URL fetching (`POST /ai/knowledge/url`), and RBAC-tagged NBOS business record sync (`POST /ai/knowledge/sync-record` for `project`, `crm_deal`, `crm_lead`, `erp_customer`).
   - Adds immutable `AIKnowledgeVersion` revision snapshots, collection editing/deletion (`PATCH/DELETE /ai/collections/{id}`), source content patching (`PATCH /ai/knowledge/{id}`), hybrid vector + FTS/lexical retrieval diagnostics (`POST /ai/rag/search/diagnostics`), and stale-model indexing warnings.
3. **Controlled Specialist Agents & Internal Tool Registry (`src/nbos/services/ai_agent_service.py`, `ai/tool_registry.py`, `ai/tools.py`):**
   - Implements `business_intelligence`, `crm_assistant`, `project_operations`, and strictly read-only `finance_assistant` bounded by tool allowlists, max step limits, timeouts, date-range context filtering, and persisted `AIAgentRun` execution traces (`GET /ai/agents`, `POST /ai/agents/{agent_code}/run`, `GET /ai/agent-runs`).
   - Exposes provider-independent internal tool specs and JSON Schemas via `GET /ai/tools` (`read_only`, `low_risk_write`, `sensitive_write`).
4. **Expanded Payload-Bound Human Approvals (`src/nbos/services/ai_action_service.py`):**
   - Expands controlled action proposals with `update_task`, `create_project`, and `draft_customer_communication` (stored with `external_send=False`), retaining `payload_sha256` integrity validation, `idempotency_key` deduplication, 24h expiry, and execution-time RBAC re-verification.
5. **Model Context Protocol (MCP) Client & Tool Governance (`src/nbos/ai/mcp_client.py`, `services/mcp_service.py`, `api/v1/integrations.py`):**
   - Integrates official `mcp` Python SDK transports (`streamable_http`, `sse`, `stdio`), SSRF outbound URL firewall (`validate_outbound_url`), stdio command allowlisting (`_validate_stdio_command`, blocked in staging/production), Fernet-encrypted credentials (`encrypt_secret` / `decrypt_secret`), default-deny discovered tools (`MCPToolEntry.is_enabled=False`), JSON Schema input validation, secret masking (`redact_secrets`), and 32 KB response truncation (`sanitize_tool_output`).
6. **Event-Driven Workflow Automation Engine (`src/nbos/services/workflow_service.py`):**
   - Connects CRM, Finance, Project, and Task domain service hooks (`lead.created`, `deal.won`, `invoice.created`, `invoice.overdue`, `payment.recorded`, `project.created`, `project.delayed`, `task.assigned`, `task.overdue`, `milestone.completed`) to condition evaluation (`eq`, `neq`, `contains`, `in`, `gt`, `gte`, `lt`, `lte`), bounded actions (`create_task`, `assign_task`, `create_notification`, `generate_summary`, `prepare_draft`, `request_approval`), idempotency, savepoint error containment, recursion-depth guard, manual test runs, retries, and AI-assisted structured rule drafting (`POST /ai/workflows/suggest`).
7. **Frontend Workspaces & Administration (`apps/web/src/app/app/ai/*`, `/app/integrations`, `components/ai/*`):**
   - Created `/app/ai/agents` and `/app/ai/workflows`.
   - Upgraded `/app/ai`, `/app/ai/knowledge`, `/app/ai/knowledge/[sourceId]`, `/app/ai/actions`, `/app/ai/usage` (Model Registry + per-user/embedding usage), and `/app/integrations` (live MCP Server Integration Console).

---

## 2. Database Models & Migrations (`0012_prompt06_ai_intelligence`)

Additive schema extensions in `apps/api/src/nbos/db/models/integrations_ai.py`:
- Extended `ai_knowledge_sources` (`source_url`, `sync_entity_type`, `sync_entity_id`), `ai_action_proposals` (`risk_level`, `target_entity_type`, `target_entity_id`, `reason`, `agent_run_id`, `workflow_run_id`), and `ai_execution_records` (`cost_known`, `correlation_id`, `agent_code`, `workflow_run_id`).
- Added tables: `ai_knowledge_versions`, `ai_model_configs`, `ai_agent_runs`, `mcp_servers`, `mcp_tools`, `ai_workflows`, `ai_workflow_runs`.
- Backfilled new RBAC permissions (`ai.manage`, `ai.workflows.read`, `ai.workflows.manage`) idempotently for system roles (`owner`, `admin`, `manager`).

---

## 3. Feature Verification Classification

| Capability | Status | Evidence & Scope Notes |
| --- | --- | --- |
| AI Provider Gateway, Model Registry & Quota Governance | **Implemented and verified** | Model enable/disable, `503` unconfigured honesty, SSE streaming, per-user telemetry tested via `test_prompt06_ai_intelligence.py`, Vitest & Next.js build. Live external OpenAI/Gemini API calls require deployment API keys. |
| Tenant-Isolated RAG, URL Fetch, Record Sync & Versioning | **Implemented and verified** | Upload, pasted text, immutable versioning (`v1`/`v2`), SSRF IP/scheme blocks, project record sync, and hybrid diagnostics verified in `pytest` & Playwright E2E; `pgvector` live SQL executes in CI (`pgvector/pgvector:pg16`). |
| Specialist Agents, Tool Registry & Human Approvals | **Implemented and verified** | All 4 agents, read-only `finance_assistant` enforcement, `payload_sha256` tamper `409` block, `create_project`, `draft_customer_communication` tested in `pytest`, Vitest & E2E. |
| MCP Client Integration Layer (`stdio`/`streamable_http`/`sse`) | **Implemented and verified** | Tested end-to-end against real local Python `FastMCP` server (`tests/mcp_test_server.py`) in both `pytest` and Playwright E2E (discovery, default-deny, enable toggle, schema error `422`, RBAC `403`, secret redaction, 32KB truncation). Production external SaaS MCP endpoints remain unconfigured until credentials are supplied. |
| Event-Driven Workflow Automation Engine | **Implemented and verified** | Wired to all 10 domain triggers; `lead.created` -> `create_task`, conditions, idempotency, failure/retry, and AI structured suggestions verified in `pytest`, Vitest & live Playwright E2E. |
| PostgreSQL 16 + `pgvector` Migration Chain (`0001..0012`) | **Implemented but not locally executed live** | Local Windows workstation lacks Docker/`psql`/`pg_ctl`; offline PostgreSQL SQL DDL upgrade (`0001..0012`) and downgrade (`0012..0011`) generated cleanly via Alembic; live `pgvector/pgvector:pg16` execution runs via `.github/workflows/ci.yml`. |
