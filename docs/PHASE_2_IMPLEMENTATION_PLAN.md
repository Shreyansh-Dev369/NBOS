# NBOS Version 1 — Phase 2 Implementation Plan

**Baseline Commit:** `30cdf9f`  
**Scope:** Full database-backed implementation of the five core NBOS business modules, cross-module integrations, dashboard analytics, automated tests, and documentation.

---

## 1. Execution Sequence & Dependency Rationale

| Order | Module | Code | Prerequisites | Why This Order |
|---|---|---|---|---|
| 1 | **Task Management** | `tasks` | Core platform | Shared operational task backbone used by CRM follow-ups, Projects, and general operations |
| 2 | **ERP Core** | `erp_core` | Core platform | Shared `customers`, `vendors`, `products/services`, `departments`, and sales/purchase records |
| 3 | **CRM** | `crm` | `tasks`, `erp_core` | Lead conversion creates/reuses `erp_customers`; follow-ups create shared `tasks` |
| 4 | **Finance** | `finance` | `erp_core` | Invoices reference `erp_customers`; expenses/payments reference `erp_vendors` & ERP records |
| 5 | **Project Management** | `projects` | `tasks` | Projects and milestones attach directly to shared `tasks`; progress derives from task state |
| 6 | **Dashboard & Analytics** | `platform` | All 5 modules | Aggregates real authorized records across enabled modules into `/app` overview |

---

## 2. Database Migrations Strategy

Each module lands with an additive, reversible Alembic migration extending PostgreSQL (and SQLite test compatibility):

1. `0002_task_management.py`: `tasks`, `task_labels`, `task_label_links`, `task_comments`, `task_activities`, `task_dependencies`.
2. `0003_erp_core.py`: `erp_departments`, `erp_products`, `erp_inventory_movements`, `erp_customers`, `erp_vendors`, `erp_sales_records`, `erp_purchase_records`.
3. `0004_crm.py`: `crm_pipelines`, `crm_pipeline_stages`, `crm_companies`, `crm_contacts`, `crm_leads`, `crm_deals`, `crm_interactions`.
4. `0005_finance.py`: `finance_categories`, `finance_transactions`, `finance_invoices`, `finance_invoice_items`, `finance_payments`.
5. `0006_projects.py`: `projects`, `project_members`, `project_milestones`, `project_comments`, `project_activities`, plus `tasks.project_id` and `tasks.milestone_id` foreign keys.

All tables carry `organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE` and composite tenant indexes.

---

## 3. Security & Authorization Rules

- Every router resolves `TenantContext` via `get_tenant_context`, enforces `require_module("<module>")`, and enforces `require_permission("<perm>")`.
- Object-level authorization:
  - Employees without team-wide/admin overrides operate cleanly within tenant boundaries; project-level visibility checks `project_members` for non-admin employees.
  - Sensitive mutations (task deletions, lead conversions, financial approvals/payments, invoice voiding, project member changes) emit immutable `audit_events`.
- Monetary integrity: all currency quantities use `DECIMAL(14, 2)` / `Decimal` on Python and PostgreSQL; client-submitted invoice totals are ignored and recomputed server-side.

---

## 4. UI & UX Architecture

- All pages render inside `AppShell` using NBOS semantic tokens (`globals.css`), `DataTable`, `Dialog`, `Button`, `FormField`, `Badge`, and `StateView`.
- Module routes:
  - `/app/tasks` & `/app/tasks/[taskId]` — My Tasks, Team Tasks, Overdue/Completed filters, List & Kanban board views, detail panel with comments, labels, dependencies, and activity timeline.
  - `/app/erp` — Products & Services (with explicit inventory movement ledger), Customers, Vendors, Departments, Sales & Purchase records.
  - `/app/crm` — Leads (with transactional conversion), Contacts, Companies, Deals & configurable Pipeline Kanban, Interactions & shared follow-up Tasks.
  - `/app/finance` — Financial summary (cash received vs invoiced vs outstanding), Income & Expenses with date filtering & CSV export, Invoices with line-item builder, Payments with overpayment protection, and valid PDF download.
  - `/app/projects` & `/app/projects/[projectId]` — Project directory, member roster, milestones, shared project tasks, activity log, and server-derived progress metrics.
  - `/app` — Role- and module-aware cross-module overview dashboard backed solely by live PostgreSQL aggregates.

---

## 5. Verification Gates per Module

Before committing each module:
1. `ruff check src alembic tests` passes with 0 errors.
2. `mypy src` (`strict = true`) passes with 0 errors.
3. Module unit, business-rule, RBAC, and cross-tenant isolation `pytest` tests pass.
4. `npm run lint`, `npm run typecheck`, `vitest run`, and `next build` pass with 0 errors.
5. Playwright end-to-end tests verify complete cross-module workflows after all 5 modules integrate.
