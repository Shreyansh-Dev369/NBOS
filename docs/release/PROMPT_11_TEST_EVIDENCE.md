# NBOS Version 2.1 — Automated Test Evidence

**Date:** 2026-12-25  
**Host:** Windows PowerShell 5.1, 8 GB RAM workstation, local PostgreSQL 16 + `pgvector` (`D:\pg16_nbos`), Google Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`).

---

## 1. Backend Verification (PostgreSQL 16 + `pgvector`)

| Check | Command | Result | Exit Code |
|---|---|---|---|
| Ruff lint | `ruff check src tests/test_prompt11_v2_1_completion.py` | `All checks passed!` | `0` |
| Strict Mypy | `mypy src` | `Success: no issues found in 125 source files` | `0` |
| Alembic migration & rollback cycle (`nbos_test`, clean schema w/ `vector`) | `alembic upgrade head` -> `downgrade 0018_v2_marketing_helpdesk` -> `upgrade head` | `CLEAN_UP1=0`, `CLEAN_DOWN18=0`, `CLEAN_UP2=0` | `0` |
| `nbos_qa` schema verification | Forward-only check on `nbos_qa` | At `0019_v2_1_crm_deal_inventory (head)` with `crm_deals` columns (`product_id`, `warehouse_id`, `product_quantity`, `auto_reserve_on_win`), both indexes, and both FKs | `0` |
| Full Pytest suite (PG16) | `NBOS_TEST_DATABASE_URL=.../nbos_test pytest -q` | **`65 passed in 269.50s (0:04:29)`** (0 failed, 0 skipped; includes Prompt 11 concurrency, security, BI, returns cap, and AI internal-note exclusion tests) | `0` |
| OpenAPI surface | `nbos.main.app.openapi()` | `233` paths / `336` operations (up from Prompt 10's `229`/`332`) | `0` |
| Live API health check | `GET http://127.0.0.1:8000/api/v1/health` | `200 OK`, `database_connected: true`, `database_dialect: "postgresql"` | `0` |

### Key Prompt 11 Backend Test Functions (`apps/api/tests/test_prompt11_v2_1_completion.py`)

1. `test_crm_deal_inventory_reservation_lifecycle_and_security` — opt-in auto-reserve, `crm.write`-missing `403`, service product `422`, active-reservation drift `409`, insufficient stock rollback, Lost/reopen release, duplicate idempotency.
2. `test_v2_1_payroll_procurement_helpdesk_bi_and_ai_guards` — deactivated payroll component skipped, awarded RFQ guards `409`, draft PO return `409`, cross-tenant supply-chain exception `422`, executive CSV `procurement` inclusion, AI/BI payroll restrictions.
3. `test_v2_1_bi_department_breakdown_concurrency_and_returns_cap` — dept-scoped BI attendance/leave breakdowns, GRN(5) -> Return(3 OK) -> Return(3 `409`), concurrent CRM deal auto-reserve race (`[200, 409]` via `asyncio.gather`), Helpdesk internal note excluded from AI context.

*Note:* No backend source file was edited after the `65/65` pytest, `ruff`, and `mypy` runs above (subsequent edits were frontend-only in `dialog.tsx`, `payroll/page.tsx`, `helpdesk/page.tsx`, `bi/page.tsx`, `next.config.ts`, `v2-modules.test.tsx`, and `prompt11-v2-1-qa.spec.ts`).

---

## 2. Frontend Verification (`apps/web`)

| Check | Command | Result | Exit Code |
|---|---|---|---|
| TypeScript (`tsc`) | `node .\node_modules\typescript\bin\tsc --noEmit` | `0` errors (re-run after final BI fix) | `0` |
| ESLint (modified files) | `node .\node_modules\eslint\bin\eslint.js ...` across all 10 edited frontend files + spec | `0` errors, `0` warnings (`ESLINT_EXIT=0` after final BI fix; untouched V1/root files carried forward from Prompt 10's 4-batch pass) | `0` |
| Vitest unit & component suite | `node .\node_modules\vitest\vitest.mjs run --maxWorkers=1 --no-file-parallelism` | **`Test Files 15 passed (15), Tests 55 passed (55)`** in `26.82s` (includes HRMS `Docs` RBAC test & BI field-mapping regression test) | `0` |
| Next.js `16.5.1` production build | `$env:NEXT_BUILD_CPUS="2"; $env:TEMP="D:\nbos_tmp"; node .\node_modules\next\dist\bin\next build` | **`53/53` static pages generated in `801ms`** (`BUILD_EXIT=0`) | `0` |

*Environment note:* Earlier combined `vitest + next build` and default 7-worker `next build` invocations hit Windows V8 commit OOM (`EXIT=134`) because free virtual memory was `~928 MB`. Adding opt-in `NEXT_BUILD_CPUS=2` in `apps/web/next.config.ts` resolved static generation cleanly.

---

## 3. End-to-End Browser QA (Playwright + Google Chrome)

| Check | Command | Result | Exit Code |
|---|---|---|---|
| Paced full V2.1 QA spec | `PLAYWRIGHT_EXECUTABLE_PATH="C:\Program Files\Google\Chrome\Application\chrome.exe" NBOS_QA_SHOT_DIR="D:\nbos_tmp\qa-screenshots" node .\node_modules\@playwright\test\cli.js test e2e/prompt11-v2-1-qa.spec.ts --reporter=list` | **`1 passed (2.8m)`** — zero console errors, zero HTTP `>=400`, zero desktop/mobile horizontal overflow | `0` |

*Intermediate failures resolved cleanly during QA:*
1. Static-banner wait selectors (`v2-payroll`, `v2-bi`) replaced with live hydrated data matchers.
2. Strict-mode selector collisions in Helpdesk dialog and Procurement `Supplier Documents` dialog scoped to `role="dialog"` / `role="heading"`.
3. Production `120 req/min` rate limiter triggered HTTP `429` during unpaced run — resolved with 3-batch pacing (limiter untouched).
4. `C:` disk hit `0 MB` free on `mobile-bi.png` — redirected `TEMP`/`TMP`/`NBOS_QA_SHOT_DIR` to `D:\nbos_tmp\`.
5. `prompt10-v2-modules.spec.ts` was not re-run separately in this pass; all 9 V2 routes, V1 routes, and V2.1 interactive workflows are verified by `prompt11-v2-1-qa.spec.ts` + PG16 + Vitest.
