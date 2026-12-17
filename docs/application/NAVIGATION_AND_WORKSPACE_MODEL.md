# NBOS Navigation & Workspace Model

**Document:** `docs/application/NAVIGATION_AND_WORKSPACE_MODEL.md`  
**Implementation:** `apps/web/src/lib/navigation-registry.ts`, `apps/web/src/lib/auth-context.tsx`, `apps/api/src/nbos/api/v1/organizations.py`

---

## 1. Single Source of Truth Navigation Registry

All primary, module, intelligence, and governance navigation definitions live exclusively in `NAVIGATION_REGISTRY` (`apps/web/src/lib/navigation-registry.ts`). No route duplicates sidebar definitions.

Each registry item specifies:
- `id`, `label`, `href`, `icon`, `exact`
- `group`: `"main"` | `"modules"` | `"additional"` | `"admin"`
- `moduleCode` / `anyModuleCodes` (per-organization enablement prerequisite)
- `permission` / `anyPermissions` (RBAC permission prerequisite)
- `status`: `"active"` | `"planned"` (`Reports` is explicitly marked `"planned"` and rendered non-clickable so unavailable features never appear operational)
- `keywords`: search terms for the Command Palette

### Navigation Groups
- **Main:** `Overview` (`/app`), `My Work` (`/app/my-work` when `tasks` or `projects` is enabled and readable)
- **Modules:** `Tasks` (`/app/tasks`), `CRM` (`/app/crm`), `ERP Core` (`/app/erp`), `Finance` (`/app/finance`), `Projects` (`/app/projects`)
- **Intelligence:** `AI Assistant` (`/app/ai`), `Knowledge` (`/app/ai/knowledge`), `Reports` (`status: "planned"`)
- **Administration:** `Team` (`/app/team`), `Roles & RBAC` (`/app/roles`), `Integrations` (`/app/integrations`), `Modules` (`/app/modules`), `Audit Trail` (`/app/audit`), `Settings` (`/app/settings`)

When modules are disabled for an organization and the user holds `modules.read`, the sidebar displays a concise `"Inactive modules (N)"` indicator linking to `/app/modules` rather than rendering disabled modules as active links.

---

## 2. Contextual Breadcrumbs

`resolveBreadcrumbs(pathname, pageTitle)` derives structured `<Breadcrumbs>` automatically inside `AppShell`:
- `/app` → `Overview`
- `/app/crm/leads/[leadId]` → `Overview → CRM → Leads → {Lead Name}`
- `/app/crm/deals/[dealId]` → `Overview → CRM → Deals → {Deal Title}`
- `/app/finance/invoices/[invoiceId]` → `Overview → Finance → Invoices → Invoice {Number}`
- `/app/projects/[projectId]` → `Overview → Projects → {Code — Name}`
- `/app/tasks/[taskId]` → `Overview → Tasks → {Task Title}`
- `/app/ai/knowledge/[sourceId]` → `Overview → AI Assistant → Knowledge Base → {Document Title}`

---

## 3. Multi-Tenant Workspace Switching & Server Authority

- **Server-Side Persistence:** Clicking an organization in `OrganizationSwitcher` calls `POST /api/v1/organizations/{org_id}/switch`, updating `UserSession.active_organization_id` in PostgreSQL/SQLite after verifying active `Membership`.
- **Full Context Reload:** `AuthContext.switchOrganization` updates `activeOrgId`, awaits `refreshMe()` to fetch fresh `permissions` and `enabled_modules` for the selected organization, and triggers `nbos-notifications-changed`.
- **Zero Frontend-Only Tenant Trust:** Every API call includes `{org_id}` in its URL and is re-validated on FastAPI by `get_tenant_context` (`Membership` + `Role` + `OrganizationModule`) before touching tenant data. Switching organizations resets `GlobalSearchBox` via React `key={activeMembership.organization_id}`.

---

## 4. Global Search & Command Palette

- **Global Search (`GET /api/v1/organizations/{org_id}/search?q=...`):** Implemented in `apps/api/src/nbos/services/search_service.py` with escaped `ILIKE` matching, module gating, RBAC filtering, and object-level project access checks (`list_projects`). Searches Tasks, Projects, CRM (Leads, Deals, Contacts, Companies), ERP Core (Customers, Products, Vendors), and Finance (Invoices, Transactions).
- **Command Palette (`Ctrl+K` / `⌘K`):** Combines permission-aware Quick Actions (`Create new task`, `Add CRM lead`, `Create project`, `Record finance transaction`), permitted routes from `NAVIGATION_REGISTRY` + `EXTRA_COMMAND_ROUTES`, and utility actions (theme toggle, sidebar toggle).
