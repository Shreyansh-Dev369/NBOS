# NBOS Prompt 03 — Repository Audit & Architecture Assessment

**Document:** `docs/application/PROMPT_03_REPOSITORY_AUDIT.md`  
**Audit Scope:** Full-stack inspection of `D:\NBOS` (`apps/api`, `apps/web`, `docs/`, `infra/`, `.github/workflows/ci.yml`) prior to Prompt 03 execution.  
**Baseline Verification:** Backend Pytest (`29 passed in 17.24s`), Frontend Vitest (`10 files, 26 passed`).

---

## 1. Executive Summary

NBOS already has a mature multi-tenant FastAPI + PostgreSQL (`pgvector`) backend across Phase 1–3 (`0001`–`0008` migrations), a complete Prompt 1 Design System ("Modern Business Architecture"), and a complete Prompt 2 public marketing site (`/`). However, inspecting the authenticated workspace shell (`apps/web/src/components/shell/app-shell.tsx`), executive dashboard (`apps/web/src/app/app/page.tsx`), notifications, and settings reveals several structural, functional, and UX gaps against the Prompt 03 specification.

---

## 2. Existing Architecture

### 2.1 Backend (`apps/api/src/nbos`)
- **Framework & Database:** FastAPI modular monolith (`Python >=3.12`), async SQLAlchemy `2.0`, Alembic (`0001`–`0008`), PostgreSQL 16 + `pgvector` (with `aiosqlite` test fallback).
- **Security & Auth (`api/dependencies.py`, `services/auth_service.py`):**
  - Argon2id password hashing, short-lived `HS256` JWT access tokens, SHA-256-hashed rotating opaque refresh tokens (`user_sessions`), `HttpOnly` cookies + `X-NBOS-CSRF` verification on cookie mutations, and sliding-window rate limiting.
  - `get_tenant_context` resolves active `Membership`, `Role`, `RolePermission`, and enabled `OrganizationModule` rows directly from the database on every request.
  - `TenantScopedRepository` enforces `organization_id` isolation; `require_permission` records `rbac.permission_denied` audit events; `require_module` returns `403 module_disabled`.
- **Domain & Modules (`domain/modules.py`, `domain/permissions.py`):**
  - 6 persistent modules: `tasks`, `erp_core`, `crm`, `finance` (default disabled), `projects`, `ai_assistant`.
  - 4 system roles (`owner`, `admin`, `manager`, `employee`) + custom role creation against `PERMISSION_CATALOG` (34 canonical permissions).
  - Object-level access control in Projects (`lead` / `contributor` / `viewer`).
- **Business & Platform Services (`services/`):**
  - `task_service.py`, `erp_service.py`, `crm_service.py`, `finance_service.py` (`Decimal(14,2)`), `project_service.py`, `dashboard_service.py`, `notification_service.py`, `audit_service.py`, `module_service.py`, `organization_service.py`, `integration_service.py`, `ai_*_service.py`.

### 2.2 Frontend (`apps/web/src`)
- **Framework:** Next.js `16.5.1` App Router, React `19.3.1`, TypeScript strict (`strict: true`, `noUncheckedIndexedAccess`), Tailwind CSS v4.
- **Prompt 1 Design System (Complete & Preserved):**
  - Tokens & Themes (`src/styles/tokens.css`, `themes.css`, `typography.css`, `motion.css`) implementing Light (`#F8F7F4` canvas + `#121317` obsidian shell + `#1D4ED8` cobalt) and Dark (`#0B0C0F` canvas + `#08090B` shell + `#60A5FA` cobalt) themes with `Manrope` + `IBM Plex Mono` and zero-flash pre-paint initialization (`app/layout.tsx`).
  - Brand (`src/components/brand/nbos-brand.tsx`), Layout (`src/components/layout/workspace-frame.tsx`), UI primitives (`src/components/ui/*`: `Breadcrumbs`, `CommandMenu`, `DataTable`, `Dialog`, `Drawer`, `DropdownMenu`, `Popover`, `TintedMetricCard`, `MetricStrip`, `AreaTrendChart`, `SectionTabs`, `Tooltip`, `ToastProvider`, `LoadingState`/`EmptyState`/`ErrorState`), Product primitives (`src/components/product/*`).
- **Prompt 2 Marketing Site (Complete & Preserved):**
  - Public pages `/`, `/platform`, `/modules`, `/modules/[slug]`, `/solutions`, `/pricing`, `/resources`, `/about`, `/contact` + `/login`, `/register`, `/onboarding`.
- **Authenticated Routes (`src/app/app/**`):**
  - `/app` (Overview), `/app/tasks`, `/app/tasks/[taskId]`, `/app/crm`, `/app/crm/leads/[leadId]`, `/app/crm/deals/[dealId]`, `/app/erp`, `/app/finance`, `/app/finance/invoices/[invoiceId]`, `/app/projects`, `/app/projects/[projectId]`, `/app/ai`, `/app/ai/knowledge`, `/app/ai/knowledge/[sourceId]`, `/app/ai/actions`, `/app/ai/usage`, `/app/team`, `/app/roles`, `/app/modules`, `/app/modules/[moduleCode]`, `/app/integrations`, `/app/audit`, `/app/notifications`, `/app/settings`, `/app/design-system`.

---

## 3. Existing Capabilities vs. Prompt 03 Gaps

| Area | Existing Capability | Missing / Incomplete Capability |
|---|---|---|
| **Navigation Registry** | Hardcoded arrays inside `app-shell.tsx` | Single maintainable navigation registry powering sidebar, breadcrumbs, and command palette; missing `My Work` hub and honest `Planned` status indicator for upcoming `Reports`. |
| **Sidebar & Collapse UX** | Basic expanded/collapsed toggle; hidden org switcher when collapsed; raw `title` attribute | Persisted sidebar collapse preference (`localStorage` + user prefs), accessible `<Tooltip>` on collapsed items, compact org badge/switcher when collapsed, keyboard arrow navigation, accessible focus-trapped mobile drawer (`role="dialog"`). |
| **Topbar & Breadcrumbs** | Flat `org / title` text; `Breadcrumbs` primitive unused | Route-derived contextual `<Breadcrumbs>` (e.g., `CRM -> Leads -> Detail`), dedicated Help/Support popover, richer User Profile Menu (preferences, profile link, org settings, theme, sidebar toggle, sign out). |
| **Workspace Selector** | Native `<select>` showing `name (role)` | Custom accessible switcher displaying org initials/monogram, slug identifier, active check indicator, switching state feedback, and clean reload/refresh across shell + notifications. |
| **Global Search** | No backend search endpoint; topbar button opens static route `CommandMenu` | Real tenant-scoped, RBAC- and module-gated backend search (`GET /api/v1/organizations/{org_id}/search`) across Tasks, CRM (Leads/Deals/Contacts/Companies), Projects (with object-level RBAC), ERP (Customers/Products), and Finance (Invoices/Transactions), plus debounced Topbar Global Search UI with loading/empty/error/grouped results/keyboard navigation. |
| **Command Palette** | Static route jump list only (`⌘K`) | Permission-aware productivity commands (navigate, create task/lead/project/transaction, open notifications, toggle theme/sidebar, jump to settings) + live backend entity lookup. |
| **Executive Dashboard** | Single monolithic `/app/page.tsx` (`846` lines) with Finance/CRM spotlight, 4 KPI cards, tabs (`Tasks`/`Projects`/`Audit`), AI card, Module Topology | Role-aware dashboard framing/prioritization; time-aware greeting + reporting period presets; permission-gated Quick Actions with working creation modals; deterministic Attention & Action Center (overdue tasks, overdue/unpaid invoices, CRM follow-ups due, delayed projects & upcoming milestones); Tasks overview (`Assigned to me`, `Due today`, `Overdue`, `Completed`); CRM highlights; Finance receivables/recent transactions; Project delayed/milestone tracking; permission-safe Business Activity Feed with actor names & record links; honest module-disabled callouts. |
| **Notification Center** | `GET /notifications`, `POST /{id}/read`, topbar popover silently ignores errors | `POST /notifications/read-all` backend endpoint + UI; popover loading/error/retry states, manual refresh, destination links, timestamps, and live unread badge sync between `/app/notifications` and `AppShell`. |
| **Workspace & Personal Settings** | Only Organization Profile + Governance links | Coherent multi-section Settings: Personal Profile (`PATCH /api/v1/auth/me`), Personal Preferences (theme, sidebar state, date format, workspace density persisted via `User.preferences_json` + `localStorage`), Organization Profile & Team entry, Access & Security (change password + active session listing/revocation via `GET /auth/sessions` & `POST /auth/sessions/{id}/revoke`), and Module Configuration overview. |

---

## 4. Relevant Backend Endpoints & Additions Planned

### Existing Endpoints Reused
- `GET /api/v1/auth/me`, `POST /api/v1/auth/logout`, `POST /api/v1/auth/refresh`
- `GET/PATCH /api/v1/organizations/{org_id}`, `POST /api/v1/organizations/{org_id}/switch`
- `GET/PUT /api/v1/organizations/{org_id}/modules[/{module_code}]`
- `GET /api/v1/organizations/{org_id}/dashboard/summary`
- `GET /api/v1/organizations/{org_id}/notifications`, `POST /api/v1/organizations/{org_id}/notifications/{id}/read`
- `GET /api/v1/organizations/{org_id}/audit-events`
- `GET /api/v1/organizations/{org_id}/integrations`
- `GET /api/v1/organizations/{org_id}/ai/status`
- Module CRUD endpoints under `/tasks`, `/crm`, `/erp`, `/finance`, `/projects`

### New / Extended Backend Endpoints (Prompt 03)
1. `PATCH /api/v1/auth/me` — Update user `full_name` and personal `preferences` (`preferences_json` on `users`, Alembic migration `0009`).
2. `POST /api/v1/auth/change-password` — Verify current Argon2 password, enforce complexity, rotate password hash, audit log.
3. `GET /api/v1/auth/sessions` & `POST /api/v1/auth/sessions/{session_id}/revoke` — Inspect and revoke caller's own active `UserSession` records.
4. `POST /api/v1/organizations/{org_id}/notifications/read-all` — Mark all personal unread notifications read in the active tenant.
5. `GET /api/v1/organizations/{org_id}/search` — Unified tenant-scoped, RBAC- and module-enforced global entity search.
6. Extended `GET /api/v1/organizations/{org_id}/dashboard/summary` — Additive fields preserving existing contract: expanded task metrics (`my_due_today_count`, `my_overdue_count`, `my_completed_count`, `my_tasks`, `overdue_tasks`), project `delayed_projects_count` & `upcoming_milestones`, `crm_highlights`, `finance_highlights`, deterministic `attention_items`, and permission-safe `recent_activity` with actor names.

---

## 5. Security Constraints Verified

1. **Server-Authoritative Tenant Context:** Every tenant endpoint uses `get_tenant_context` (`Membership` + `Role` + `OrganizationModule`). Workspace switching persists `active_organization_id` server-side via `POST /api/v1/organizations/{org_id}/switch`.
2. **RBAC & Module Isolation:** Global search and dashboard aggregation check BOTH `module in tenant.enabled_modules` and `<module>.read in tenant.permissions`, and project queries reuse `_require_project_access` / `list_projects` object-level access filtering.
3. **Audit & Sensitive Data Protection:** `recent_activity` never leaks restricted `finance` or `audit` records to roles lacking those permissions.
4. **Monetary Precision:** All financial metrics remain server-computed with `Decimal(14, 2)` and formatted without client floating-point arithmetic.
5. **CSRF & Cookie Auth:** All new mutations (`PATCH /auth/me`, `POST /auth/change-password`, `POST /auth/sessions/{id}/revoke`, `POST /notifications/read-all`) flow through `apiFetch`, preserving `X-NBOS-CSRF` + `credentials: "include"`.

---

## 6. Implementation Plan

1. **Backend Extensions & Migration (`0009`):** Add `preferences_json`, profile/session endpoints, `notifications/read-all`, `search` service/router, and enriched `dashboard_service` aggregations with full Pytest coverage (including cross-tenant, RBAC, and object-level isolation tests).
2. **Navigation Registry, Preferences & Workspace Switcher:** Create `navigation-registry.ts`, `preferences-context.tsx`, route breadcrumb resolver, and upgraded `OrganizationSwitcher` with initials, slug, and collapsed-mode popover.
3. **Application Shell, Global Search & Command Palette:** Refactor `AppShell` with persisted sidebar state, tooltips, accessible mobile drawer, topbar `Breadcrumbs`, live debounced Global Search, enhanced `CommandMenu` with quick actions, upgraded Notification Center popover, Help popover, and rich User Profile Menu.
4. **Role-Aware Executive Dashboard & `/app/my-work`:** Decompose `/app/page.tsx` into modular components (`DashboardHeader`, `ExecutiveKpiGrid`, `AttentionCenter`, `BusinessActivityFeed`, module summaries, quick-create modals, module-disabled views) and add `/app/my-work`.
5. **Notification Inbox & Multi-Section Settings:** Upgrade `/app/notifications` and `/app/settings` with real backend persistence.
6. **Testing, Live Browser Visual QA & Documentation:** Run `ruff`, `mypy`, `pytest`, `eslint`, `tsc`, `vitest`, `next build`, live Playwright + Chrome verification across Light/Dark themes and Mobile/Tablet/Desktop viewports, inspect all 13+ screenshots, fix any defects, write all 8 `docs/application/*.md` documents, and commit cleanly.
