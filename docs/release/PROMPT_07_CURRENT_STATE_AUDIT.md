# PROMPT 07 — CURRENT STATE AUDIT

**Repository:** `D:\NBOS`  
**Starting Git State:** Branch `main` at commit `2aca744` (`feat(v1): implement NBOS AI intelligence layer`), 2 commits ahead of `origin/main` (`https://github.com/Shreyansh-Dev369/NBOS.git`), clean working tree.  
**Audit Scope:** Full-repository inspection of Prompts 01–06 across backend (`apps/api`), frontend (`apps/web`), migrations (`alembic/versions/0001`–`0012`), CI/CD (`.github/workflows/ci.yml`), infrastructure (`infra/`), scripts (`scripts/`), tests, and documentation (`docs/`).

---

## 1. Baseline Verification Before Prompt 07 Edits

| Check | Command / Scope | Observed Outcome | Environment Notes |
| --- | --- | --- | --- |
| Backend Lint | `ruff check src alembic tests` | Passed (`All checks passed!`) | Local Windows `.venv` (Python `3.14.6`) |
| Backend Types | `mypy src` | Passed (`Success: no issues found in 98 source files`) | Local `.venv` |
| Backend Unit/API Tests | `pytest -q` | `44 passed in 53.03s` | Executed against SQLite (`aiosqlite`), **not** PostgreSQL 16 + `pgvector` |
| Offline PostgreSQL Upgrade DDL | `alembic upgrade head --sql` (`postgresql+asyncpg://...`) | Exit `0`, 1,551 SQL lines, single head `0012_prompt06_ai_intelligence` | Offline SQL generation only |
| Offline PostgreSQL Downgrade DDL | `alembic downgrade head:base --sql` | Exit `0`, 354 SQL lines | Offline SQL generation only |
| Environment Validation Script | `scripts/validate_env.py` (missing `DATABASE_URL`) | Exits non-zero (`[ENV ERROR] DATABASE_URL is required.`) | Verified failure behavior |
| Frontend Lint | `npm run lint` | Passed | Node `v24.18.0` |
| Frontend Typecheck | `npm run typecheck` | Passed | Node `v24.18.0` |
| Frontend Unit/Component Tests | `npm test` | `14 passed (14)` files, `47 passed (47)` tests | Emits React `act(...)` warning in `src/__tests__/tasks-page.test.tsx` |
| Frontend Production Build | `npm run build` | Passed (Next.js `16.5.1`, 44 routes built) | Verified production build |
| Local PostgreSQL 16 + pgvector | `docker`, `psql`, local DB service | Not available on Windows host | Blocked locally; Google Chrome exists at `C:\Program Files\Google\Chrome\Application\chrome.exe` for Playwright |

---

## 2. Release State Classification

### A. Implemented and Verified (Before Prompt 07 Hardening)

- **Modular-Monolith Foundation (`apps/api`, `apps/web`):**
  - FastAPI REST API (`nbos.main:app`) organized into cleanly separated routers (`api/v1/`), services (`services/`), schemas (`schemas/`), domain catalogs (`domain/permissions.py` with 37 canonical `PermissionSpec` entries, `domain/modules.py`), and SQLAlchemy ORM models (`db/models/`).
  - Next.js 16.5.1 frontend (`apps/web`) with typed `apiFetch` client (`lib/api-client.ts`), `AuthContext`, `PreferencesContext`, `ThemeContext`, and unified visual design system (`styles/tokens.css`, `themes.css`, `typography.css`).
- **Platform Authentication, Organizations, Roles, Modules, Notifications & Search Core:**
  - Registration, workspace onboarding, login/logout, JWT access token + HttpOnly refresh cookie flow, organization member management, role management, module enablement, global search endpoints, and persistent notifications covered by baseline suites (`test_auth_and_security.py`, `test_rbac_and_invitations.py`, `test_tenant_isolation.py`, `test_shell_search_and_profile.py`).
- **Core Business Modules Data Model & Baseline CRUD:**
  - CRM (`CRMLead`, contacts, companies, deals, activities), ERP (`ERPCustomer`, products, sales), Finance (invoices, line items, Decimal totals/tax/discount calculations, payments, receivables), Projects, and Tasks (`Project`, project membership, `Task`, status transitions, comments, checklists/subtasks, dependencies) with SQLite API coverage (`test_dashboard_and_cross_module.py`).
- **AI Provider Abstraction & Policy Framework:**
  - Provider gateway (`ai/gateway.py`), `UnconfiguredLLMProvider` honest fallback (no fake completions), Gemini & OpenAI HTTP providers, model registry (`ai/registry.py`), RAG ingestion/chunking/search scaffolding (`services/rag_service.py`), tool registry, risk classification, payload-bound action approvals (`services/ai_action_service.py`), MCP client/service, usage tracking, and workflow automation engine (`services/workflow_service.py`) covered on SQLite (`test_modules_and_ai.py`, `test_ai_rag.py`, `test_ai_assistant_actions_usage.py`).
- **Frontend Production Build & Component Baseline:**
  - 44 Next.js App Router pages compile, lint, typecheck, and pass 47 Vitest tests.

### B. Implemented but Not Adequately Tested

1. **PostgreSQL 16 + `pgvector` Runtime Execution:**
   - Offline Alembic DDL succeeds, and `.github/workflows/ci.yml` defines a PostgreSQL job, **but live PostgreSQL 16 runtime verification (`pgvector` `cosine_distance`, multi-dimension embeddings, `tsvector`/`ts_rank_cd`, clean migration `upgrade` -> `downgrade` -> `upgrade`, concurrent transactions) has not yet been executed locally**.
2. **End-to-End Cross-Module Workflows A–F & Edge Concurrency:**
   - Full browser + backend cross-module journeys (Lead conversion -> Deal won -> Deal-to-Project retry idempotency -> Task reassignment workflows -> Invoice + payment -> Assistant across CRM/Projects/Finance + payload-bound agent execution) lack consolidated release-validation integration tests and a full Prompt 07 Playwright pass.
3. **Security Edge Cases Confirmed During Audit (Requiring Fixes + Regression Tests):**
   - **Cookie Refresh CSRF Defense:** `apps/api/src/nbos/api/v1/auth.py` validates `Origin` against `cors_origins` when cookie-only `/refresh` is invoked without a JSON body, but does not enforce double-submit `X-NBOS-CSRF == nbos_csrf_token` cookie validation.
   - **Spoofable Client IP for Rate Limiting:** `apps/api/src/nbos/api/dependencies.py` (`get_client_ip`) unconditionally trusts `X-Forwarded-For`, allowing direct callers to spoof client IPs and evade rate limits.
   - **Password Change Session Hygiene:** `services/auth_service.py` (`change_user_password`) does not revoke other active `UserSession` records on password change.
   - **Role/Member Privilege Boundaries:** `services/organization_service.py` (`update_member`, custom role creation) must be audited and tightened against non-owner privilege escalation or owner mutation.
   - **AI Route Permission Granularity:** `PUT /ai/models` in `apps/api/src/nbos/api/v1/ai.py` checks `ai.use` instead of `ai.manage`; `PUT /ai/policy` must be verified against `ai.manage` / `ai.approve` expectations.
   - **Gemini Model ID Path Interpolation:** `apps/api/src/nbos/ai/providers/gemini.py` and `ai/registry.py` interpolate `model_id` directly into the Gemini API URL without strict character allowlist validation.
   - **Knowledge Deletion Source Permission:** `services/rag_service.py` (`delete_knowledge_source`) checks `ai.knowledge.write` at the router level but omits `source.required_permission` / `collection.required_permission` checks in the service.
   - **Approval Concurrency Race:** `services/ai_action_service.py` (`approve_and_execute_action`) checks `pending` status without an atomic row lock / conditional update against concurrent execution.
   - **Workflow Savepoint / Membership Integrity:** `services/workflow_service.py` runs action execution inside `session.begin_nested()` while `create_action_proposal` commits the session, and accepts workflow `assignee_user_id` without verifying organization membership.

### C. Partially Implemented (Confirmed Defects & Gaps Across Stack)

1. **Database Schema vs. Model & Timezone Alignment:**
   - `0001_initial_foundation.py` creates `ai_execution_records.model` as `String(100)`, while `db/models/integrations_ai.py` declares `String(120)`.
   - `finance_service.py`, `api/v1/erp.py`, and `ai_action_service.py` use server-local `date.today()` instead of `org_today(tenant.organization_timezone)`.
   - `search_service.py` queries `CRMLead` without filtering `is_archived == False`.
   - `crm_service.py` (`convert_lead`) relies on `.scalar_one()` where lock-safe `.scalar_one_or_none()` is safer under retries/races.
2. **Task Reassignment Workflow Trigger:**
   - `services/task_service.py` records `"reassigned"` in `changes`, but the workflow dispatcher checks `c.startswith("assignee")`, silently skipping `task.assigned` notifications/workflows on reassignment.
3. **Dashboard AI Activity Visibility:**
   - `services/dashboard_service.py` gates audit entries using `f"{mod_code}.read"`, which skips `ai_assistant` events because the canonical permission is `ai.use` (not `ai_assistant.read`).
4. **Frontend Integration, Error Handling & Access Guards:**
   - `apps/web/src/app/app/tasks/[taskId]/page.tsx` sends ignored `clear_assignee` instead of `unassign: true`, omits `clear_estimated_hours: true`, and closes the edit dialog on `patchTask` failure.
   - `apps/web/src/components/ai/knowledge-extended.tsx` reads `.name` instead of `.full_name` when syncing `crm_lead` options.
   - `apps/web/src/components/modules/module-shared.tsx` (`ModuleAccessGuard`) checks nonexistent permission `"modules.manage"` (canonical is `"modules.configure"`) and links to `/app/settings` instead of `/app/modules`.
   - `apps/web/src/lib/use-async-resource.ts` does not transition `loading: true` when `enabled` turns true or `depsKey` changes, risking stale data flash on org switch.
   - `apps/web/src/components/dashboard/dashboard-utils.ts` (`computeDatePreset`) and `QuickCreateModal` convert local calendar dates via `.toISOString().slice(0, 10)`, causing off-by-one UTC date shifts.
   - `apps/web/src/app/app/my-work/page.tsx` lacks `<ModuleAccessGuard>`, swallows API failures with `.catch(() => null)`, performs an unused `view=overdue` fetch, and does not emit notification state changes or surface errors in `markNotifRead`.
   - `apps/web/src/app/app/page.tsx` links "New invoice" without triggering `?create=invoice` handling in `finance/page.tsx`, and lacks an inline guard for inverted `dateFrom > dateTo` filters.
   - `apps/web/src/app/app/audit/page.tsx` has no pagination UI controls when `total > 50` and lacks an explicit `audit.read` guard / table `aria-label`.
   - `apps/web/src/app/app/settings/page.tsx` lacks module-disable confirmation, overwrites non-standard currency/timezone values with 4 hardcoded dropdown options, and swallows failed preference sync.
   - `apps/web/src/app/app/ai/{page,knowledge/page,knowledge/[sourceId]/page,actions/page,usage/page}` lack `<ModuleAccessGuard>`, allow 1-character inputs that fail backend min-length `2` validation, and show `0d` badge when `embedding_dim == 0`.
   - `apps/web/src/app/app/projects/[projectId]/page.tsx` exposes the comment form without write permission and reuses ambiguous milestone button labels.
   - `apps/web/src/app/app/finance/invoices/[invoiceId]/page.tsx` renders raw `balance_due` without `formatMoney`.
   - `apps/web/src/app/app/crm/page.tsx` and `erp/page.tsx` source lookup dropdowns from paginated table state rather than unfiltered lookup lists.
5. **Documentation & Marketing Copy Synchronization:**
   - Legacy architecture docs (`docs/ARCHITECTURE.md`, `docs/DATABASE_SCHEMA.md`, `docs/SECURITY_MODEL.md`) reference older migration spans (`0001`–`0008`) instead of `0001`–`0012`.
   - Marketing sections (`ai-and-integrations-section.tsx`, `resources-explorer.tsx`) claim `"34"` permissions instead of the actual `37`, and describe MCP as `"Planned (Phase 4)"` despite live `MCPConsole` administration existing in V1.

### D. UI-Only or Placeholder

- **External Channel Integrations Beyond Core Web App:** No external SMTP/SMS/WhatsApp delivery services are implemented; notifications are strictly persisted in-app (`Notification` records in the database and UI popover). Marketing `/api/contact` handling must remain clearly scoped as web lead/contact intake rather than full outbound email automation.
- **Standalone Inventory Warehouse Management:** ERP tracks customers, products/services catalog, and operational sales records only to the implemented schema extent; multi-warehouse inventory stock transfers/valuation are out of V1 scope.
- **Third-Party SaaS MCP Servers by Default:** Only administrator-configured HTTP MCP server registrations exist; no pre-connected third-party SaaS credentials or servers are bundled.

### E. Missing

- Unified release-gate documentation set under `docs/release/`.
- Dedicated cross-module V1 release-validation backend suite (`test_prompt07_release_validation.py`), live PostgreSQL + `pgvector` test suite (`test_postgres_pgvector_integration.py`), and consolidated Prompt 07 Playwright E2E + Light/Dark Responsive Visual QA suite (`prompt07-v1-release.spec.ts`).
- Alembic migration `0013` aligning `ai_execution_records.model` length (`120`) and release-hardening indexes if needed.

### F. Blocked by External Infrastructure or Credentials

- **Local PostgreSQL 16 + `pgvector` Execution:** `docker`, `psql`, and local PostgreSQL services are unavailable in this Windows workstation environment (`scripts/verify_postgres.ps1` cannot execute against a live DB locally). Remediation: validate PostgreSQL DDL cleanly offline via `alembic --sql`, implement dedicated PostgreSQL/pgvector integration tests, and harden `.github/workflows/ci.yml` to run full migration upgrade/downgrade/re-upgrade + pgvector retrieval + concurrency checks in CI.
- **Live Cloud LLM / Embedding Provider Calls (`GEMINI_API_KEY`, `OPENAI_API_KEY`):** No real external API credentials are stored in the repository; live external LLM completions are unconfigured locally and exercised safely via `UnconfiguredLLMProvider` and deterministic test doubles rather than fabricated responses.
