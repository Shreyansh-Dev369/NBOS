# NBOS Version 1 — Prompt 09 UI/UX & Live Browser Validation

**Browser:** Google Chrome headless via Playwright (`1.66.0`) against `http://127.0.0.1:3000` (Next.js `16.5.1`) + FastAPI (`http://127.0.0.1:8000`)  
**Viewports Tested:** Desktop (`1440x900`) and Mobile (`390x844`)  
**Database:** Live persistent `nbos_qa` + full-stack E2E `nbos_test` (PostgreSQL 16.16 + `pgvector`)

---

## 1. Visual & Functional Browser Walkthrough Coverage

Inspected `/` (marketing page) plus all **19** authenticated `/app/*` workspace views logged in as `qa.owner@nbos-qa.example`, capturing and visually reviewing desktop & mobile screenshots:

- `/` Landing Page (`01-landing.png`), `/login`, `/app` Dashboard (`02-dashboard.png`, `02-dashboard-mobile.png`), `/app/crm` (`03-crm.png`), `/app/erp` (`04-erp.png`), `/app/finance` (`05-finance.png`), `/app/projects` (`06-projects.png`), `/app/tasks` (`07-tasks.png`), `/app/my-work`, `/app/notifications`, `/app/ai` (`08-ai-assistant.png`), `/app/ai/knowledge` (`09-ai-knowledge.png`), `/app/ai/agents` (`10-ai-agents.png`), `/app/ai/actions` (`11-ai-actions.png`), `/app/ai/workflows`, `/app/ai/usage`, `/app/integrations`, `/app/audit` (`12-audit-trail.png`), `/app/team`, `/app/roles`, `/app/modules` (`14-modules.png`), and `/app/settings` (`13-settings.png`).

---

## 2. UI/UX Defects Found & Fixed in Prompt 09

| Defect Identified | Screen / File | Root Cause | Fix & Retest Outcome |
|---|---|---|---|
| **Mobile Horizontal Overflow (`448px > 390px`)** | `/app` Dashboard (`components/dashboard/module-panels.tsx`) | `FinanceOverviewPanel`'s `<div className="grid gap-5 md:grid-cols-2">` lacked `min-w-0` on its two grid columns (`Outstanding Invoices` and `Recent Transactions`), causing long invoice labels (`INV-0002 · Northwind Industrial Billing`) to widen the mobile viewport to `448px`. | Added `min-w-0` on both columns, `min-w-0 flex-1` on text wrappers, and `truncate` on invoice/transaction sublines. **Retest:** `0` horizontal overflow (`scrollWidth <= clientWidth + 2`) across desktop & `390px` mobile. |
| **Audit Trail Filter/Inspect Gaps** | `apps/web/src/app/app/audit/page.tsx` | Missing `Actor` column, `outcome` filter, `entity_type` filter, and metadata/request ID inspection view. | Added Actor column, `outcome`/`entity_type` filters, and per-row `Inspect` dialog displaying full metadata JSON & Request ID. **Retest:** Visually inspected & verified dialog open/close in Chrome. |
| **Admin Pages Missing Module Guard** | `/app/team`, `/app/roles`, `/app/modules`, `/app/integrations` | Admin pages omitted `<ModuleAccessGuard>`, showing raw fetch errors instead of structured permission fallback banners. | Wrapped with `<ModuleAccessGuard>` (`org.read` / `roles.read` / `modules.configure`). |
| **Blocked / Cancelled Task Complete Action** | `projects/[projectId]/page.tsx`, `tasks/[taskId]/page.tsx`, `dashboard/module-panels.tsx` | UI offered one-click Complete on `blocked` or `cancelled` tasks or without `tasks.write`, triggering avoidable 403/409 errors. | Hid complete action for `blocked`/`cancelled` tasks and enforced `tasks.write` check cleanly. |
| **Finance Deadline Toast Count Mismatch** | `apps/web/src/app/app/finance/page.tsx` | Read non-existent toast property instead of `res.created_alerts`. | Fixed to `res.created_alerts`. |
| **Quick-Create Modal Hardcoded Currency** | `components/shell/quick-create-modal.tsx` | Defaulted quick-create currency instead of reading active workspace `currency`. | Switched to dynamic workspace currency. |
| **ERP Product Cost Exposure Edge Case** | `erp/products/[productId]/page.tsx` | Included `cost_price` state handling unnecessarily when `!canViewCost`. | Explicitly omitted `cost_price` when `!canViewCost`. |
| **Settings Sessions Stale After Password Change** | `app/app/settings/page.tsx` | Active sessions list did not refresh immediately after password rotation. | Added `reloadSessions()` right after password update. |
| **AI Chat Org Switch, SSE Error, & Env Filter** | `app/app/ai/page.tsx` | Org switcher could keep stale conversation pane; trailing SSE `event: error` frames were unhandled; models missing `configured_in_env` were selectable. | Added `key={orgId}`, SSE trailing frame flush & `event: error` surface, and `configured_in_env` filter. |
| **AI Usage, Agents, Knowledge & Workflows Fixes** | `ai/usage`, `ai/agents`, `ai/knowledge`, `ai/workflows` | Quota form cleared other policy caps on save & cited wrong permission string (`ai.manage`); Agents page referenced mismatched field names (`step.name`, `prop.preview_summary`); Knowledge upload didn't reset `<input type="file">`; Knowledge detail edit dialog didn't pre-fill content or surface `mutationError`; Workflows used `{{full_name}}` vs `{full_name}` and lacked explicit fields for `assign_task`/`create_notification`/`request_approval`. | Fixed all field bindings, state resets, error banners, and sample templates. |

---

## 3. Runtime & Accessibility Checks During Live Audit

- **Console & Page Errors:** `0` `console.error`, `0` uncaught `pageerror`, `0` HTTP `5xx`, `0` unexpected HTTP `4xx` across all `19` app routes.
- **Unconfigured AI UI Honesty:** When `LLM_PROVIDER=none`, `/app/ai` and `/app/ai/agents` display unambiguous amber/neutral status banners (`LLM: Unconfigured`, `Embeddings: Unconfigured`, `"No LLM provider configured. Set LLM_PROVIDER and LLM_API_KEY to enable live inference."`) without mocked answers.
- **Sidecar Navigation (`Reports [PLANNED]`):** Intentionally badge-labeled `PLANNED` as non-V1 scope rather than a broken dead button.
