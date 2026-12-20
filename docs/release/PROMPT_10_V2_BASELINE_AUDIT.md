# NBOS Version 2 — Prompt 10 Baseline Audit

**Audit Date:** 2026-12-20  
**Repository Path:** `D:\NBOS`  
**Git Branch:** `main` (ahead of `origin/main` by 5 commits)  
**Verified Baseline Commit:** `9045d787ad80f502067cc2581bf14d81ab3fe4a1` (`9045d78`)  
**Expected Baseline Commit:** `9045d78` — **EXACT MATCH**  
**Working Tree:** Clean (`nothing to commit, working tree clean`)

---

## 1. Verified Local Environment

| Component | Observed Reality | Status |
|---|---|---|
| Python | `3.14.6` (`apps/api/.venv`) | Ready |
| Node.js / npm | `v24.18.0` / `npm 11.16.0` | Ready |
| PostgreSQL 16 | `PostgreSQL 16.16` listening on `127.0.0.1:5432` | Running |
| `pgvector` extension | `1.0.0` installed in PostgreSQL | Active |
| Existing Databases | `nbos_qa` (persistent QA DB at `0013_v1_release_hardening`), `nbos_test` (disposable test DB) | Verified |
| `nbos_qa` Public Tables | `60` (`59` ORM tables + `alembic_version`) | Verified |
| Docker CLI | Not installed in local Windows environment | Noted (native PG16 service running) |

---

## 2. Existing V1 Architecture & Inventory

- **Modular Monolith Stack:** FastAPI (`0.141.1`), SQLAlchemy (`2.0.52` async), Alembic (`1.19.1`), Pydantic v2 (`2.13.4`), Next.js (`16.5.1`), React (`19.3.1`), TypeScript (`5.9.3`), Tailwind CSS (`4.3.5`), Vitest (`5.1.2`), Playwright (`1.66.0`).
- **Backend API Surface (`apps/api/src/nbos`):**
  - `18` router modules registered in `api/v1/router.py`
  - `131` OpenAPI paths, `187` operations
  - `6` canonical V1 modules in `domain/modules.py`: `tasks`, `erp_core`, `crm`, `finance`, `projects`, `ai_assistant`
  - `37` canonical permissions in `domain/permissions.py`
  - `4` system roles: `owner` (all 37 perms), `admin` (36 perms, excludes `org.update`), `manager` (25 perms), `employee` (10 perms)
  - `13` Alembic migrations: `0001_initial_foundation` through `0013_v1_release_hardening`
  - `59` SQLAlchemy ORM tables across `identity`, `platform`, `tasks`, `erp`, `crm`, `finance`, `projects`, `integrations_ai`
- **Frontend Surface (`apps/web/src`):**
  - `46` route files (`45` `page.tsx` + `1` `route.ts` `/api/contact`)
  - Design system tokens in `src/styles/tokens.css`, `src/styles/themes.css` (Light Architectural Paper + Dark Obsidian Slate), `src/styles/typography.css`, `src/styles/motion.css`
  - Navigation registry in `src/lib/navigation-registry.ts` (currently lists `Reports` as `status: "planned"`)
  - Shared UI primitives in `src/components/ui/*`, shell in `src/components/shell/*`, module helpers in `src/components/modules/module-shared.tsx`
- **Cross-Cutting Infrastructure Ready for V2 Extension:**
  - Auth & Session: Argon2id, JWT access (`15m`), refresh token rotation (`14d`), `HttpOnly` + `SameSite=Lax` cookies, CSRF double-submit (`X-NBOS-CSRF`), per-IP rate limiting.
  - Tenant Isolation: `TenantContext` + `TenantScopedRepository` + mandatory `organization_id` scoping on every table and query.
  - Audit Trail: Append-only `AuditEvent` via `record_audit_event()` with recursive secret redaction.
  - Notifications: Permission- and module-filtered `Notification` table via `create_notification_if_absent()` / `notify_users_with_permission()`.
  - Workflow Automation: Event-driven `dispatch_workflow_event()` in `services/workflow_service.py`.
  - Global Search: RBAC/module-filtered `global_workspace_search()` in `services/search_service.py`.
  - AI / RAG / Agents / MCP: Provider-independent gateway (`LLMProvider` / `EmbeddingProvider`), `pgvector` SQL RAG, SHA-256 bound human-approved action proposals, specialist agents, MCP gateway with SSRF hardening.

---

## 3. Preserved QA Bootstrap State (`nbos_qa`)

- **Dedicated QA Organization:** `NBOS QA Workspace` (`slug`: `nbos-qa-workspace`)
- **Dedicated QA Owner Login:** `qa.owner@nbos-qa.example` (`is_active = t`, credentials stored solely in gitignored `.env.qa` — never read or echoed into logs/docs)
- **Isolated Competitor Organization:** `Isolated Private Corp` (`slug`: `isolated-private-corp`, owner `isolated.tenant@nbos-other.example`)
- **Additional Existing Local User:** `dev.shreyansh369@gmal.cpm` (`is_active = t` — preserved untouched)
- **Constraint Enforced:** `nbos_qa` will NOT be reset or dropped; only forward Alembic migrations and idempotent QA bootstrap extensions will run against `nbos_qa`. Destructive migration/downgrade/upgrade testing will run strictly against `nbos_test`.

---

## 4. Known V1 Release Blockers Retained Open

Per Prompt 09 (`PROMPT_09_REMAINING_BLOCKERS.md` and `PROMPT_09_FINAL_ACCEPTANCE_REPORT.md`), the following 4 external operational gates remain **OPEN / BLOCKED** and are NOT claimed as resolved:

1. **BLK-01 — Live External AI Provider Credentials (`LLM` & `Embeddings`):** `GEMINI_API_KEY` / `LLM_API_KEY` unset; `OPENAI_API_KEY` returned HTTP `401` on Prompt 09 probe. NBOS continues running honestly in `Unconfigured` mode (`503` on live inference endpoints with explicit UI status banners).
2. **BLK-02 — Remote GitHub Actions CI Run:** `gh` CLI absent locally and local commits remain unpushed to `origin/main`. CI stages are reproduced locally only.
3. **BLK-03 — Hosted Staging Deployment:** `vercel` CLI logged out; no managed staging environment or cloud PostgreSQL URL provisioned.
4. **BLK-04 — Managed Cloud Database PITR Drill:** Only local PG16 `pg_dump`/`pg_restore` is verified; cloud automated snapshots/PITR await cloud DB provisioning.

---

## 5. V1 Entities Reused by V2 (Zero Duplication Guarantee)

- `ERPDepartment` -> extended with hierarchy (`parent_department_id`, `description`, `cost_center`) and reused by HRMS, Payroll, BI.
- `ERPProduct` -> extended with inventory thresholds (`min_stock_level`, `max_stock_level`, `reorder_point`, `reorder_quantity`, `valuation_method`, `allow_negative_stock`) and reused by Inventory, Warehouse, Procurement, Supply Chain, BI.
- `ERPInventoryMovement` -> extended with `warehouse_id`, `location_id`, `stock_bucket`, `balance_after`, `unit_cost`, `source_module`, `idempotency_key` and reused as the single canonical stock ledger.
- `ERPVendor` -> extended with supplier management metadata (`contact_name`, `website`, `tax_id`, `address`, `lead_time_days`, `rating`, `supplier_tier`) and reused by Procurement, Supply Chain, Finance, BI.
- `ERPCustomer`, `CRMCompany`, `CRMContact`, `CRMLead`, `CRMDeal`, `CRMInteraction` -> reused directly by Marketing attribution and Helpdesk ticketing.
- `FinanceCategory`, `FinanceTransaction`, `FinanceInvoice`, `FinancePayment` -> reused for Payroll reconciliation, Procurement supplier invoice reconciliation, and Marketing expense tracking.
