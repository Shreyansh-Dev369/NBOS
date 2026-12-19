# NBOS V1 — KNOWN LIMITATIONS & EXTERNAL DEPENDENCIES

This document records verified boundaries, intentionally deferred capabilities, and external prerequisites for NBOS Version 1.

---

## 1. Environment-Blocked Verifications in Current Workstation Pass

| Area | Limitation / Blocker | Mitigation Already Implemented | Required Next Action Before Production Cutover |
| --- | --- | --- | --- |
| Live PostgreSQL 16 + `pgvector` Runtime | Local Windows host has no `docker`, `psql`, or PostgreSQL 16 service running; live migration execution and `pgvector` operator tests are **BLOCKED locally**. | Verified offline PostgreSQL DDL (`0001`–`0013_v1_release_hardening`), added `case()` dimension-guard for mixed `Vector(None)` columns, created [test_postgres_pgvector_integration.py](file:///D:/NBOS/apps/api/tests/test_postgres_pgvector_integration.py), and wired `pgvector/pgvector:pg16` into [.github/workflows/ci.yml](file:///D:/NBOS/.github/workflows/ci.yml). | Run GitHub Actions CI (`backend-quality-and-postgres` & `e2e-full-stack`) or execute [scripts/verify_postgres.ps1](file:///D:/NBOS/scripts/verify_postgres.ps1) against Docker Compose. |
| Live External LLM & Embedding Calls | No `LLM_API_KEY` or `EMBEDDING_API_KEY` is configured in the repository or local environment. Live third-party Gemini/OpenAI HTTP generation is **BLOCKED**. | Verified honest `503 provider_not_configured` error behavior, transparent UI banners, strict `validate_model_identifier()` checks, and deterministic test doubles for RAG/assistant/action/usage pipelines. | Supply valid server-side `LLM_PROVIDER`, `LLM_API_KEY`, `EMBEDDING_PROVIDER`, and `EMBEDDING_API_KEY` secrets in deployment configuration. |
| Networked Vulnerability Audit | Offline pass did not execute `pip-audit` or `npm audit` against live CVE advisories. | Locked project manifests and verified ESLint, TypeScript, Ruff, and Mypy. | Run dependency vulnerability scans in CI/CD prior to production release artifact promotion. |

---

## 2. Explicit Product Scope Boundaries in V1

1. **No Outbound Email, SMS, or WhatsApp Transport:**
   - Notifications are stored and managed in-app (`Notification` records, unread badge, popover, and `/app/notifications`).
   - Workspace invitations return invite links/tokens via API/UI for manual sharing because outbound SMTP delivery is not wired in V1.
   - Public `/api/contact` submission forwards only when `NBOS_CONTACT_WEBHOOK_URL` is configured and otherwise reports unconfigured status cleanly.
2. **ERP Core Operational Scope (Not Full Multi-Warehouse Accounting):**
   - ERP Core supports canonical customers (`ERPCustomer`), products/services catalog, cost-price permission masking (`erp_core.write` / `finance.read`), and sales records connected to Finance invoices.
   - Multi-warehouse stock transfers, FIFO/LIFO inventory valuation layers, and automated GL journal postings are outside V1 scope.
3. **MCP Integrations Scope:**
   - NBOS provides live HTTP MCP server administration, SSRF validation, tool discovery, per-tool tenant allowlisting, and execution auditing ([mcp_service.py](file:///D:/NBOS/apps/api/src/nbos/services/mcp_service.py), `/app/integrations`).
   - No pre-connected third-party SaaS OAuth apps (Slack/Salesforce/Jira/etc.) are bundled out of the box.
4. **Process-Local In-Memory Rate Limiter:**
   - `apps/api/src/nbos/core/rate_limit.py` tracks login and API rate limits in Python memory per worker process. Multi-replica deployments must enforce shared edge/WAF rate limiting in front of NBOS or add a Redis-backed limiter in a future release.
5. **SQLite Development Usage vs. Alembic Migrations:**
   - Alembic migrations (`0001`–`0013_v1_release_hardening`) require PostgreSQL 16 (migration `0007` calls `op.create_foreign_key()` without SQLite batch mode). Local SQLite test/E2E runs initialize schemas directly via SQLAlchemy metadata (`Base.metadata.create_all`).
6. **Non-Blocking Vitest Warning (`tasks-page.test.tsx`):**
   - Existing unit test [tasks-page.test.tsx](file:///D:/NBOS/apps/web/src/__tests__/tasks-page.test.tsx) emits React `act(...)` warnings to stderr on async state updates inside `TasksWorkspaceInner` while passing all assertions (`VITEST_EXIT=0`).
