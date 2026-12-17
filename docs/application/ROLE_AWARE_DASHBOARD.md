# NBOS Role-Aware Executive Dashboard

**Status:** Implemented (`apps/web/src/components/dashboard/`, `apps/web/src/app/app/page.tsx`, `apps/api/src/nbos/services/dashboard_service.py`)

## Overview

The authenticated overview at `/app` does not hardcode a single static dashboard layout or trust frontend role labels as an authorization boundary. Instead, **two independent layers** cooperate cleanly:

1. **Authoritative Backend Enforcement (`dashboard_service.py`)**
   - Every section of `GET /api/v1/organizations/{org_id}/dashboard/summary` independently verifies **both** module enablement (`ModuleInstallation` / `org_modules`) **and** the caller's effective tenant permissions (`TenantContext.permissions`).
   - Unauthorized or disabled modules return `null` sections rather than zero-padded or leaked tenant records.
   - `recent_activity` branches by `audit.read`: users with `audit.read` receive humanized workspace audit events; users without `audit.read` receive only non-sensitive activity synthesized from modules they are explicitly permitted to read (tasks, projects, CRM leads).
   - `attention_items` merges only objects from authorized modules (`finance.read`, `tasks.read`, `projects.read`, `crm.read`) sorted deterministically by severity (`danger`, `warning`, `info`).

2. **Adaptive Frontend Presentation (`resolveDashboardLens`)**
   - Defined in `apps/web/src/components/dashboard/dashboard-utils.ts`.
   - Selects a UX lens (`DashboardLens`) strictly from runtime `hasPermission(...)` and `isModuleEnabled(...)` checks rather than branching on string role names such as `"Owner"` or `"Manager"`.

---

## Dashboard Lenses (`DashboardLens`)

| Lens | Resolution Condition | Header Subtitle & Lens Pill | Hero Spotlight Priority | Secondary Operational Focus |
| :--- | :--- | :--- | :--- | :--- |
| **`executive`** | Holds governance permissions (`org.update`, `audit.read`, or `roles.manage`) **or** has Finance paired with CRM or Projects | `Executive View` | `FinanceSummary` (`Cash Received` + `AreaTrendChart`), falling back to CRM or Workspace Summary | Right-column tinted KPI cards across CRM, Projects, Tasks, and ERP; Row 2 `AttentionCenter` + `TasksOverviewPanel`; Receivables & Ledger; CRM & Projects breakdown; Business Activity; Platform Readiness; Module Topology |
| **`finance`** | Enabled `finance` + `finance.read`, without admin/cross-module override | `Finance Operations View` | `FinanceSummary` ledger & monthly trend card | Row 2 pairs `AttentionCenter` directly with `FinanceOverviewPanel` (`Outstanding Invoices` + `Recent Ledger Transactions`) before other modules |
| **`sales`** | Enabled `crm` + `crm.read`, without Finance and without `projects.manage` | `Sales & Pipeline View` | `CRM Pipeline` hero card (`open_pipeline_value`, deals by stage, won value, lead conversion) | Row 2 pairs `AttentionCenter` directly with `CrmOverviewPanel` (`Open Leads`, `Active Deals`, `Won Value`, `Follow-ups Due`, stage funnel, recent leads) |
| **`delivery`** | Enabled `projects` + `projects.read` + `projects.manage` (without admin/Finance) | `Delivery & Operations View` | `Workspace Summary` (`My Open`, `Due Today`, `Overdue`) paired with `Projects Delivery` and `Tasks Assigned` cards | `AttentionCenter` + `TasksOverviewPanel` alongside `ProjectsOverviewPanel` (`Active`, `Delayed`, `Avg Progress`, project bars, `Upcoming Milestones`) |
| **`contributor`** | Standard workspace member (e.g., Tasks + Read Projects) | `Personal Workspace View` | `Workspace Summary` personal deadline focus (`Assigned to me`, `Due today`, `Overdue`) | Focuses on personal `TasksOverviewPanel` (`My Tasks`, `Overdue`, `All Recent` with inline completion), permitted `ProjectsOverviewPanel` / `AttentionCenter`, and non-audit `BusinessActivityFeedPanel` |

---

## Permission-Gated Quick Actions & Integrations

- **Header Quick Actions (`apps/web/src/app/app/page.tsx`)** render exclusively when both module and write permission exist:
  - `+ New task` -> `isModuleEnabled("tasks") && hasPermission("tasks.write")`
  - `+ Add lead` -> `isModuleEnabled("crm") && hasPermission("crm.write")`
  - `+ New project` -> `isModuleEnabled("projects") && hasPermission("projects.write")`
  - `+ Record transaction` -> `isModuleEnabled("finance") && hasPermission("finance.write")`
  - `New invoice` link -> `/app/finance` when `isModuleEnabled("finance") && hasPermission("finance.write")`
- **Quick Create (`QuickCreateModal`)** dispatches `WORKSPACE_MUTATED_EVENT` (`"nbos-workspace-mutated"`) after creation so `/app` and `/app/my-work` refresh real server metrics automatically.
- **Platform & AI State Spotlight (`PlatformReadinessSpotlight`)**:
  - Displays `Protected` for connectors unless `hasPermission("integrations.read")`.
  - Displays `Open AI Assistant` only when `isModuleEnabled("ai_assistant") && hasPermission("ai.use")`.
  - Displays `Modules` button only when `hasPermission("modules.configure")`.
- **Module Topology Cards (`ModuleTopologyPanel`)**:
  - Disabled modules clearly display `Disabled` (`Available to configure` + `/app/modules` link for `modules.configure` holders, or `Contact workspace administrator`).
  - Enabled modules where the user lacks read permission display `Permission Required` (e.g., `Requires finance.read`) with **no** misleading deep link.

---

## Related Focused Workspace Route (`/app/my-work`)

Employees and managers also have a dedicated personal execution view at `/app/my-work` (`apps/web/src/app/app/my-work/page.tsx`), accessible from the top sidebar group, showing four personal counters (`Assigned Open`, `Due Today`, `My Overdue`, `Accessible Projects`) and filter tabs (`Assigned to Me`, `Overdue`, `Completed`, `My Projects`) with one-click task completion (`PATCH /api/v1/organizations/{org_id}/tasks/{task_id}`).
