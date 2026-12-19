# NBOS V1 — TEST & VERIFICATION EVIDENCE

**Starting Git Commit:** `2aca744` (`feat(v1): implement NBOS AI intelligence layer`)  
**Verification Host:** Windows workstation (Python `3.14.6` in `apps/api/.venv`, Node.js `v24.18.0`, Google Chrome / Playwright)

---

## 1. Automated Verification Summary (Executed on Final State)

| Gate | Directory | Exact Command | Observed Result | Notes |
| --- | --- | --- | --- | --- |
| Backend Lint | `apps/api` | `.\.venv\Scripts\python.exe -m ruff check src alembic tests` | **PASS** (exit `0`, `All checks passed!`) | Covers `src`, `alembic`, and all test suites including Prompt 07 tests. |
| Backend Typecheck | `apps/api` | `.\.venv\Scripts\python.exe -m mypy src` | **PASS** (exit `0`, `Success: no issues found in 98 source files`) | Strict check across entire FastAPI backend. |
| Backend Unit & Integration Tests | `apps/api` | `.\.venv\Scripts\python.exe -m pytest -v` | **PASS w/ 1 PG Skip** (exit `0`, `47 passed, 1 skipped in 64.24s`) | 47 tests passed on SQLite (`aiosqlite`), including all 3 new Prompt 07 suites; `tests/test_postgres_pgvector_integration.py::test_postgres_pgvector_multidim_isolation_and_concurrency` was `SKIPPED` (`NBOS_TEST_DATABASE_URL` unset). |
| Offline PostgreSQL Upgrade DDL | `apps/api` | `$env:DATABASE_URL="postgresql+asyncpg://postgres:postgres@localhost:5432/nbos"; .\.venv\Scripts\python.exe -m alembic upgrade head --sql` | **PASS (Offline DDL)** (exit `0`, `1,245` SQL lines) | Confirms `Context impl PostgresqlImpl.` cleanly renders `0001_initial_foundation` -> `0013_v1_release_hardening`. |
| Offline PostgreSQL Downgrade DDL | `apps/api` | `.\.venv\Scripts\python.exe -m alembic downgrade head:base --sql` | **PASS (Offline DDL)** (exit `0`, `180` SQL lines) | Steps cleanly from `0013_v1_release_hardening` back down to base. |
| Environment Config Guard | repo root | `ENVIRONMENT=production` + missing `DATABASE_URL` -> `python scripts/validate_env.py`; then valid `postgresql+asyncpg://...` + 32+ char `JWT_SECRET_KEY` -> `python scripts/validate_env.py` | **PASS** (missing DB -> exit `1`, `[ENV ERROR] DATABASE_URL is required.`; valid prod env -> exit `0`, `NBOS environment configuration is valid.`) | Verified failure & success paths cleanly. |
| Frontend ESLint | `apps/web` | `npm run lint` | **PASS** (exit `0`) | Zero ESLint errors or warnings blocking CI. |
| Frontend TypeScript | `apps/web` | `npm run typecheck` (`tsc --noEmit`) | **PASS** (exit `0`) | Zero type errors. |
| Frontend Unit & Component Tests | `apps/web` | `npm test` (`vitest run`) | **PASS** (exit `0`, `14 passed (14)` files, `47 passed (47)` tests in `11.35s`) | Note: `src/__tests__/tasks-page.test.tsx` emits two pre-existing React `act(...)` stderr warnings while passing cleanly. |
| Frontend Production Build | `apps/web` | `$env:NEXT_PUBLIC_API_BASE_URL="http://127.0.0.1:8000"; npm run build` | **PASS** (exit `0`, Next.js `16.5.1`, `44/44` routes built) | Verified static + dynamic standalone production build. |
| Full-Stack Playwright E2E + Visual QA | `apps/web` | `E2E_FULL_STACK=1 npx playwright test --workers=1` (live FastAPI `127.0.0.1:8000` on SQLite scratch DB + live Next.js `127.0.0.1:3000`) | **PASS** (`8 passed` in `2.3m`) | All 8 spec files passed with zero `pageerror` exceptions and zero horizontal overflow (`scrollWidth <= clientWidth + 2`). |
| Live PostgreSQL 16 + `pgvector` Runtime | repo root | [verify_postgres.ps1](file:///D:/NBOS/scripts/verify_postgres.ps1) / `.github/workflows/ci.yml` | **BLOCKED Locally** | Host lacks `docker`/`psql`/PostgreSQL 16 service; covered via [test_postgres_pgvector_integration.py](file:///D:/NBOS/apps/api/tests/test_postgres_pgvector_integration.py) and hardened CI workflow. |

---

## 2. Prompt 07 Backend Validation Suite Coverage

File: [test_prompt07_release_validation.py](file:///D:/NBOS/apps/api/tests/test_prompt07_release_validation.py)

1. **`test_prompt07_workflows_a_through_d_end_to_end`:**
   - **Workflow A (Lead -> Customer):** Lead creation, update, activity logging, qualification conversion to canonical `ERPCustomer`, CRM contact/deal linkage check, and duplicate conversion rejection.
   - **Workflow B (Deal -> Project):** Deal creation, pipeline progression, won state transition, project creation carrying customer/deal references, and retry idempotency preventing duplicate projects.
   - **Workflow C (Project & Tasks):** Project creation, member assignment, task assignment/reassignment (`task.assigned` workflow trigger verification), priority & timezone-aware due date, status transitions, derived project completion metrics, activity/notifications, and access control checks.
   - **Workflow D (Customer -> Finance):** Invoice creation with line items, Decimal totals/tax/discount calculations, finalization, idempotent payment recording, updated balance due, and AR reporting consistency.
2. **`test_prompt07_workflows_e_f_security_and_concurrency`:**
   - **Workflow E (Business Assistant):** Cross-module CRM/Project/Finance grounding, tenant/RBAC enforcement, and insufficient-evidence handling.
   - **Workflow F & Security Hardening:** Agent action proposal validation, payload-bound SHA-256 tamper rejection (`409`), concurrent approval `asyncio.gather` single-execution `[200, 409]`, cookie `/auth/refresh` CSRF double-submit check (`403` -> `200`), `change_user_password` prior session revocation (`401`), `get_client_ip` `X-Forwarded-For` spoof prevention (`trust_proxy_headers=False`), non-owner escalation prevention (`403`), `PUT /ai/models` / `PUT /ai/policy` strict `ai.manage` check, Gemini `validate_model_identifier` rejection of `/../`, `?`, `#`, and restricted RAG deletion `403`.
3. **`test_prompt07_unconfigured_ai_honestly_reports_unavailable`:**
   - Verifies assistant/completion calls fail transparently with `503 provider_not_configured` without fake AI completions.

---

## 3. Playwright Full-Stack E2E Spec Breakdown (`task-962`, `8 passed` / `2.3m`)

| Spec File | Duration | Status | Coverage Highlight |
| --- | --- | --- | --- |
| `foundation.spec.ts` | `3.3s` | **PASS** | Marketing, health, core layout smoke |
| `phase2-workflow.spec.ts` | `15.0s` | **PASS** | Multi-tenant onboarding, auth, RBAC core workflow |
| `phase3-ai.spec.ts` | `7.6s` | **PASS** | Core AI workspace routing & unconfigured safety |
| `prompt03-shell-dashboard.spec.ts` | `6.4s` | **PASS** | AppShell navigation, search, notifications, dashboard |
| `prompt04-business-workflows.spec.ts` | `20.4s` | **PASS** | CRM -> ERP -> Finance browser lifecycle |
| `prompt05-project-task-workflows.spec.ts` | `25.7s` | **PASS** | Projects, milestones, tasks, comments, My Work |
| `prompt06-ai-intelligence.spec.ts` | `20.8s` | **PASS** | Agents, workflows, knowledge ingestion, MCP console |
| `prompt07-v1-release.spec.ts` | `35.4s` | **PASS** | Full consolidated V1 release journey, denied-permission audit check, Desktop/Tablet/Mobile + Light/Dark visual QA |

---

## 4. Visual QA Screenshot Artifacts (`docs/qa/prompt-07/screenshots/`)

All 16 screenshots were captured cleanly by [prompt07-v1-release.spec.ts](file:///D:/NBOS/apps/web/e2e/prompt07-v1-release.spec.ts) and directly inspected:

- [01-marketing-home-light.png](file:///D:/NBOS/docs/qa/prompt-07/screenshots/01-marketing-home-light.png) — Desktop Light (`1440x900`)
- [02-marketing-home-dark.png](file:///D:/NBOS/docs/qa/prompt-07/screenshots/02-marketing-home-dark.png) — Desktop Dark (`1440x900`)
- [03-marketing-home-mobile.png](file:///D:/NBOS/docs/qa/prompt-07/screenshots/03-marketing-home-mobile.png) — Mobile (`390x844`)
- [04-dashboard-light.png](file:///D:/NBOS/docs/qa/prompt-07/screenshots/04-dashboard-light.png) — Executive Dashboard Light Desktop
- [05-dashboard-dark.png](file:///D:/NBOS/docs/qa/prompt-07/screenshots/05-dashboard-dark.png) — Executive Dashboard Dark Desktop
- [06-dashboard-tablet.png](file:///D:/NBOS/docs/qa/prompt-07/screenshots/06-dashboard-tablet.png) — Dashboard Tablet (`820x1024`)
- [07-dashboard-mobile.png](file:///D:/NBOS/docs/qa/prompt-07/screenshots/07-dashboard-mobile.png) — Dashboard Mobile (`390x844`)
- [08-crm-workspace.png](file:///D:/NBOS/docs/qa/prompt-07/screenshots/08-crm-workspace.png) — CRM Workspace
- [09-finance-workspace.png](file:///D:/NBOS/docs/qa/prompt-07/screenshots/09-finance-workspace.png) — Finance Workspace
- [10-project-workspace.png](file:///D:/NBOS/docs/qa/prompt-07/screenshots/10-project-workspace.png) — Project Workspace
- [11-task-board.png](file:///D:/NBOS/docs/qa/prompt-07/screenshots/11-task-board.png) — Task Board
- [12-ai-assistant.png](file:///D:/NBOS/docs/qa/prompt-07/screenshots/12-ai-assistant.png) — AI Assistant
- [13-ai-knowledge.png](file:///D:/NBOS/docs/qa/prompt-07/screenshots/13-ai-knowledge.png) — Knowledge Management
- [14-agent-approvals.png](file:///D:/NBOS/docs/qa/prompt-07/screenshots/14-agent-approvals.png) — Agent Approval Queue
- [15-settings-and-team.png](file:///D:/NBOS/docs/qa/prompt-07/screenshots/15-settings-and-team.png) — Workspace & Team Settings
- [16-permission-denied-audit.png](file:///D:/NBOS/docs/qa/prompt-07/screenshots/16-permission-denied-audit.png) — Restricted Member Denied Audit View
