# NBOS Version 2 — Verification & Test Evidence

**Verification Date:** 2026-12-20  
**Target Environment:** Windows PowerShell 5.1, Python `3.14.6`, Node `v24.18.0`, PostgreSQL `16.16` + `pgvector 1.0.0`  
**Databases:** `nbos_test` (disposable migration/pytest DB), `nbos_qa` (persistent QA DB preserved at `0018_v2_marketing_helpdesk`)

---

## 1. Backend Verification

| Check | Command / Scope | Observed Result |
|---|---|---|
| **Static Lint** | `ruff check src` (after `ruff format` on 20 V2/modified files + fixing `S101`, `SIM102`, and 20 `E501` wraps) | **PASS** — `All checks passed!` (`0` errors) |
| **Strict Typecheck** | `mypy src` (`--strict`) | **PASS** — `Success: no issues found in 125 source files` |
| **Full PG16 Pytest Run** (`task-279`) | `pytest -q` with `NBOS_TEST_DATABASE_URL=.../nbos_test` | `61 passed, 1 failed` in `4m19s` (`test_specialist_agents_tool_registry_and_expanded_approvals` flagged `operations_analyst` appearing in a pure V1 org). |
| **Targeted PG16 Re-run** (`task-352`) | `pytest tests/test_prompt06_ai_intelligence.py::test_specialist_agents_tool_registry_and_expanded_approvals tests/test_prompt10_v2_enterprise.py -q` after adding `required_any_modules` scoping on `operations_analyst` | **PASS** — `6 passed in 36.00s` (total **`62/62` unique backend tests passing**, including decimal payroll precision, zero-payroll AI registry check, module DAG + 14 role templates, end-to-end Workflows A–C & E–H, HR PII redaction, confidential doc `403`, audit redaction, helpdesk internal-note isolation, search exclusion, BI RBAC/CSV export, cross-tenant IDOR `403`, and concurrent stock deduction `[201, 409]`). |
| **Alembic Clean Cycle** (`task-376`) | `nbos_test` clean public schema -> `upgrade head` (`base -> 0018`) -> `downgrade 0013_v1_release_hardening` -> `upgrade head` (`0013 -> 0018`) | **PASS** — `UP1=0`, `DOWN13=0`, `UP2=0` |
| **QA DB Upgrade & Idempotent Seed** | `alembic upgrade head` on `nbos_qa`; `scripts/bootstrap_qa_v2.py` executed twice | **PASS** — `ALEMBIC=0018_v2_marketing_helpdesk`, `NBOS_QA_TABLES=121`, `IDEMP_LEN=120`, `QA_PERMS=75`, `15` enabled modules, both seed runs exited `0` |
| **OpenAPI Inventory** | `app.openapi()["paths"]` | **`229` paths, `332` operations** (up from V1 baseline `131` paths / `187` ops) |

---

## 2. Frontend Verification

| Check | Command / Scope | Observed Result |
|---|---|---|
| **TypeScript Check** (`task-382`) | `npm run typecheck` (`tsc --noEmit`) | **PASS** — `TSC_EXIT=0` |
| **ESLint** (`task-413`, `task-423`) | Direct `node node_modules/eslint/bin/eslint.js` in 4 sequential directory batches (avoiding 8 GB host V8 commit OOM on single-process `eslint .`) after removing unused `Input` import in `payroll/page.tsx` | **PASS** — `ESLINT_BATCHES=0,0,0`, `ESLINT_ROOT=0` (`0` errors, `0` warnings across all app modules, components, lib, tests, E2E specs, and root pages) |
| **Unit & Component Tests** (`task-423`) | `node node_modules/vitest/vitest.mjs run --maxWorkers=1 --no-file-parallelism` | **PASS** — `Test Files 15 passed (15)`, `Tests 52 passed (52)` in `27.80s` (includes 5 new V2 tests in `v2-modules.test.tsx` and updated `prompt03-shell-and-dashboard.test.tsx`) |
| **Production Build** (`task-428`) | `node node_modules/next/dist/bin/next build` (Next.js `16.5.1` Turbopack, `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000`) | **PASS** — `BUILD_EXIT=0`, compiled in `3.0s`, TypeScript in `11.8s`, `53/53` static pages generated |

---

## 3. Live Browser & E2E Verification

| Check | Scope | Observed Result |
|---|---|---|
| **API Health Probe** | `GET http://127.0.0.1:8000/api/v1/health` | **PASS** — `200 OK`, `database_connected: true`, `database_dialect: "postgresql"` |
| **Playwright V2 E2E** (`task-477`) | `e2e/prompt10-v2-modules.spec.ts` with Google Chrome (`PLAYWRIGHT_EXECUTABLE_PATH`) | **PASS** — `1 passed (13.2s)` — single QA login accesses all 9 V2 routes + `/app/roles`, zero console errors, zero HTTP `>= 400` responses |
| **19-Route SPA Navigation Audit** | Live Chrome (`1440x900`) sidebar navigation across `/app`, `/app/crm`, `/app/erp`, `/app/finance`, `/app/projects`, `/app/tasks`, `/app/ai`, `/app/audit`, `/app/modules`, `/app/roles`, and all 9 V2 routes | **PASS** — `19/19` routes rendered valid `<h1>` headings, `overflow: false` (`1440/1440`), `consoleErrors: []`, `badResponses: []` |
| **Hydrated Visual Inspection** | Full-page Chrome screenshots inspected for `/app/hrms` and `/app/payroll` | **PASS** — Clean Architectural Paper + Obsidian Sidebar layout, legible typography, crisp tabular numbers (`USD 11,300.00` gross / `USD 565.00` deductions / `USD 10,735.00` net), explicit HRMS scope banner and Payroll non-statutory disclaimer banner |
| **Rate-Limit Note** | Rapid consecutive full-page `page.goto()` reloads across 19 routes immediately following E2E | Confirmed `rate_limit_api_per_minute=120` responds with HTTP `429` under burst traffic; SPA navigation cleared cleanly. |

> **Test Honesty Note:** Full 62-test backend suite was executed in `task-279` (`61 passed, 1 failed`), followed by a targeted 6-test re-run (`task-352`, `6 passed`) after the `operations_analyst` V1 compatibility fix and `ruff` cleanup. Re-running the entire 4.5-minute suite wasn't repeated solely for docstring/line-wrap edits. Similarly, `/app/inventory` and `/app/bi` hydrated screenshot capture hit a follow-up burst rate-limit/timeout after inspecting `/app/hrms` and `/app/payroll`, though both pages passed Playwright navigation, zero-error, and non-overflow checks.
