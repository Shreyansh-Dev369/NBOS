# NBOS V1 — Prompt 04 Quality Assurance & Verification Report

**Date:** 2026-12-17  
**Repository:** `D:\NBOS`  
**Baseline Commit (Prompt 03):** `a1cd8ee2cca8dddbdfb156a9d78ee01a7d712dd1`  
**Verified Scope:** CRM, ERP Core, Finance, Cross-Module Workflows 1–6, RBAC & Tenant Isolation, Visual & Responsive QA.

---

## 1. Automated Verification Matrix

| Suite / Tool | Command Executed | Environment | Result | Notes |
|---|---|---|---|---|
| **Backend Lint** | `python -m ruff check src alembic tests` | Python `.venv` | **PASS** (`All checks passed!`) | Zero lint errors across `src`, `alembic`, and `tests` |
| **Backend Typecheck** | `python -m mypy src` | Python `.venv` | **PASS** (`Success: no issues found in 91 source files`) | Strict typing across schemas, services, models, and routers |
| **Backend Test Suite** | `python -m pytest -q` | SQLite (`aiosqlite`) | **PASS** (`35 passed in 27.71s`) | Covers CRM, ERP Core, Finance, rounding, idempotency, draft immutability, Customer 360 gating, cross-module search, RBAC, and multi-tenant isolation |
| **Alembic `0010` DDL** | `alembic upgrade 0009_user_preferences:head --sql` & `downgrade head:0009_user_preferences --sql` | PostgreSQL offline SQL generator (`PostgresqlImpl`) | **PASS** (DDL generated & inspected) | Clean `ALTER TABLE`, FK constraints, and unique index `uq_finance_pay_org_inv_idem` generated cleanly for upgrade & downgrade |
| **Live PostgreSQL 16 Execution** | Local check (`psql`, `pg_isready`, `docker`, `initdb`) | Local Windows host | **NOT VERIFIED LOCALLY** | Host lacks PostgreSQL/Docker binaries; full live Postgres 16 + `pgvector` verification runs in CI (`.github/workflows/ci.yml` -> `backend-quality-and-postgres` job) |
| **Frontend Typecheck** | `npm run typecheck` (`tsc --noEmit`) | Node.js / `apps/web` | **PASS** (`0` errors) | Strict TS check across all pages, modals, and shared types |
| **Frontend Lint** | `npm run lint` (`eslint .`) | ESLint 9 / React 19 rules | **PASS** (`0` errors, `0` warnings) | Enforces React 19 purity and hook safety |
| **Frontend Unit & Component Tests** | `npm test` (`vitest run`) | JSDOM / Vitest | **PASS** (`12` test files, `37` tests passed) | Includes `prompt04-modules.test.tsx` (6 tests) + zero regressions across `finance-and-dashboard`, `prompt03-shell-and-dashboard`, `marketing-website`, `design-system-foundation`, etc. |
| **Production Build** | `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000 npm run build` | Next.js `16.5.1` (Turbopack) | **PASS** (`42` routes compiled) | Standalone production server artifact generated and served |
| **Playwright Full-Stack E2E** | `E2E_FULL_STACK=1 npx playwright test --workers=1` | Live FastAPI (SQLite) + Next.js standalone (`127.0.0.1:3100`) | **PASS** (`5 passed in 1.2m`) | Passes `foundation`, `phase2-workflow`, `phase3-ai`, `prompt03-shell-dashboard`, and `prompt04-business-workflows` |

---

## 2. Visual QA Inspection Summary & Fixes Applied

21 rendered browser screenshots were captured via headless Chrome (`1440x900` desktop light & dark, `768x1024` tablet, `390x844` mobile) under `docs/qa/prompt-04/screenshots/` with programmatic zero-horizontal-overflow assertions (`document.documentElement.scrollWidth <= window.innerWidth + 2`).

### Visual & UX Issues Identified During Screenshot Inspection and Resolved
1. **Authenticated Shell Wrapping (`AppShell`):** During E2E/Visual verification, initial CRM/ERP/Finance rewrites omitted `<AppShell>`, hiding the sidebar, breadcrumbs, workspace switcher, theme switcher, notifications, and global search on module pages. Resolved cleanly by routing `ModuleAccessGuard` fallbacks and all 11 module/detail pages through `<AppShell>`.
2. **Inline Toolbar `<Select>` Width Overflow:** `CONTROL_BASE` in `form-field.tsx` uses `w-full`, which overrode `w-auto` in Tailwind CSS cascade and caused header period selectors (`All time`) and table filters (`All statuses`, `All sources`, `All owners`, `All types`) to stretch full-width onto stacked rows. Resolved by applying `!w-auto` across module header and filter `<Select>` controls.
3. **AR Aging Grid Balance:** `AR Reports` rendered 4 buckets inside a 5-column desktop grid (`lg:grid-cols-5`), leaving an empty right-hand column. Fixed to `lg:grid-cols-4`.
4. **Kanban Stage Selector Readability:** Removed the redundant `"Stage: "` prefix inside narrow 6-column Kanban deal cards so full stage names (`Prospecting`, `Closed Won`) fit cleanly without clipping.

### Captured Screenshot Inventory (`docs/qa/prompt-04/screenshots/`)
- `01-crm-overview-light.png`, `02-crm-overview-dark.png` — Light & Dark theme CRM Overview KPIs, tabs, pipeline stage volume, follow-up queue, activity feed.
- `03-crm-pipeline-board.png` — 6-column Sales Pipeline Kanban with stage sums and optimistic stage selector.
- `04-crm-leads-list.png`, `05-crm-lead-detail.png`, `06-crm-contact-detail.png`, `07-crm-company-detail.png`, `08-crm-deal-detail.png` — CRM directory, conversion identity links, timelines, and stage progression.
- `09-erp-overview.png`, `10-erp-customer-360.png`, `11-erp-product-detail.png`, `12-erp-sale-detail.png` — ERP Operations, unified Customer 360 hub (Sales + Finance AR + CRM timeline), inventory movements, and sale fulfillment/invoice handoff.
- `13-finance-overview.png`, `14-finance-invoices-list.png`, `15-finance-invoice-modal.png`, `16-finance-invoice-detail-payment.png`, `17-finance-ar-reports.png` — Cash-basis trend chart, invoice builder modal with multi-line tax & discount preview, finalized invoice lock, payment ledger, and 4-bucket AR aging report.
- `18-empty-finance-state.png`, `19-permission-restricted.png`, `20-mobile-crm.png`, `21-tablet-finance.png` — Fresh workspace empty state, employee `finance.read` restriction guard, mobile (`390x844`), and tablet (`768x1024`) responsiveness checks.

---

## 3. Known Limitations & Environment Constraints

- **PostgreSQL 16 Live Verification:** Cannot run locally due to missing `postgres`/`docker` runtime on the Windows host; requires CI execution of `.github/workflows/ci.yml` (`backend-quality-and-postgres` job) before production merge.
- **External Integrations & Gateways:** Payment recording captures bookkeeping settlements only (no live bank/UPI/card processor); notifications are in-app only (no external email/SMS delivery).
