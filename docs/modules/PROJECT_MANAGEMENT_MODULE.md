# NBOS V1 — Project Management Module

> Documented against live codebase implementation for NBOS V1 Prompt 05.

---

## 1. Purpose & Module Boundaries

The Project Management module (`projects`, declared in `apps/api/src/nbos/domain/modules.py` with dependency `("tasks",)`) enables organizations to plan, govern, staff, schedule, monitor, and deliver business initiatives on top of the shared NBOS identity, RBAC, and Tasks engine.

- **Single User Identity:** Reuses `User` + `Membership` (`apps/api/src/nbos/db/models/identity.py`). Only active organization members can own projects, own milestones, or join project teams.
- **Canonical Account Reuse:** Associates optionally with `ERPCustomer` (`Project.customer_id`), won `CRMDeal` (`Project.source_deal_id`), and `ERPSaleRecord` (`Project.erp_sale_id`) without duplicating customer/deal/sale tables.
- **Autonomous Standalone Operation:** Works fully when `crm`, `erp_core`, or `finance` modules are disabled.
- **Derived Progress Rule:** Project completion progress (`ProjectRead.progress_percent`) is computed dynamically server-side and cannot be manually spoofed:
  1. If non-cancelled project tasks (`Task.project_id == project.id` and `Task.status != "cancelled"`) exist (`total_tasks > 0`), `progress_percent = round((completed_tasks / total_tasks) * 100)`.
  2. Otherwise, if milestones exist (`total_milestones > 0`), `progress_percent = round((completed_milestones / total_milestones) * 100)`.
  3. Otherwise, `progress_percent = 0`.
- **Delayed Indicator (`is_delayed`):** A project is flagged delayed when `status` is not in `{"completed", "cancelled", "archived"}` AND any of:
  - `target_end_date < org_today(Organization.timezone)`
  - `overdue_tasks > 0`
  - `overdue_milestones > 0`

---

## 2. Data Model (`apps/api/src/nbos/db/models/projects.py` & Migration `0011`)

- **`projects`**: `id`, `organization_id`, `code` (unique per org), `name`, `description`, `status` (`planned`, `active`, `on_hold`, `completed`, `cancelled`, `archived`), `priority` (`low`, `medium`, `high`, `urgent`), `owner_user_id`, `customer_id`, `source_deal_id` (partial/unique org-scoped index `uq_projects_org_source_deal` enforcing idempotent deal conversion), `erp_sale_id`, `start_date`, `target_end_date`, `created_by_user_id`, timestamps.
- **`project_members`**: `organization_id`, `project_id`, `user_id`, `project_role` (`lead`, `contributor`, `viewer`), `added_at` (`UniqueConstraint("project_id", "user_id")`).
- **`project_milestones`**: `organization_id`, `project_id`, `title`, `description`, `due_date`, `status` (`open`, `completed`), `owner_user_id` (nullable FK to `users.id`), `completed_at`, timestamps. Indexed via `ix_project_milestones_org_due`.
- **`project_comments`**: `organization_id`, `project_id`, `author_user_id`, `body`, `created_at`, `updated_at`.
- **`project_activities`**: chronological audit trail (`event_type`, `summary`, `metadata_json`, `actor_user_id`, `created_at`).

---

## 3. Lifecycle State Machine

Implemented in `_VALID_PROJECT_TRANSITIONS` (`apps/api/src/nbos/services/project_service.py`):

| Current Status | Allowed Transitions |
| :--- | :--- |
| `planned` | `active`, `on_hold`, `cancelled`, `archived` |
| `active` | `planned`, `on_hold`, `completed`, `cancelled`, `archived` |
| `on_hold` | `planned`, `active`, `completed`, `cancelled`, `archived` |
| `completed` | `active`, `archived` |
| `cancelled` | `planned`, `active`, `archived` |
| `archived` | `planned`, `active` |

- **Closed-Project Mutation Guard:** Projects in `completed`, `cancelled`, or `archived` status reject metadata updates (other than reopening/archiving status transitions) as well as adding/editing tasks, adding/editing/deleting milestones, and modifying members with HTTP `409 Conflict` until reopened (`active` or `planned`).
- **Safe Project Deletion (`DELETE /projects/{id}`):** Requires `projects.delete`, clears linked task FK references (`project_id = None`, `milestone_id = None`) rather than stranding orphaned references, and deletes the project record with audit logging.

---

## 4. API Endpoints (`/api/v1/organizations/{org_id}/projects`)

| Method & Path | Permission | Capabilities |
| :--- | :--- | :--- |
| `GET /projects/summary` | `projects.read` | Server-computed portfolio metrics (`total`, `planned`, `active`, `on_hold`, `completed`, `cancelled`, `archived`, `delayed_projects_count`, `my_projects_count`, `upcoming_deadlines_count`, `overdue_tasks_count`, `overdue_milestones_count`, `average_progress_percent`, `upcoming_milestones`, `attention_projects`, `recent_activities`) supporting date/priority/owner/member/customer filters. |
| `POST /projects/notifications/sync-deadlines` | `projects.read` | Evaluates open milestones due within 48h or overdue (using `org_today(org.timezone)`) and emits deduplicated in-app notifications. |
| `GET /projects` | `projects.read` | Paginated list supporting `status`, `priority`, `owner_user_id`, `member_user_id`, `customer_id`, `erp_sale_id`, `date_from`, `date_to`, `my_only`, `delayed_only`, `search`, `sort_by`, `sort_dir`. |
| `POST /projects` | `projects.write` | Creates project with owner auto-membership (`lead`), optional initial `member_user_ids` (`contributor`), customer/deal/sale validation, date-order validation, and deduplicated assignment notifications. |
| `GET /projects/{project_id}` | `projects.read` + object access | Returns full workspace (`members`, `milestones` with `is_overdue` & derived task counts, `tasks`, `comments`, `activities`, and `finance.read`-gated `financial_context`). |
| `PATCH /projects/{project_id}` | `projects.write` + object write access | Updates metadata, validates lifecycle transitions, clears optional links (`clear_customer`, `clear_erp_sale`, `clear_start_date`, `clear_target_end_date`), logs `ProjectActivity`, notifies new owner. |
| `DELETE /projects/{project_id}` | `projects.delete` + object write access | Detaches project tasks, records audit event, deletes project. |
| `POST /projects/{project_id}/members` | `projects.manage` | Adds active organization member as `lead`, `contributor`, or `viewer` + notification. |
| `PATCH /projects/{project_id}/members/{user_id}` | `projects.manage` | Updates member `project_role` (cannot demote project owner below `lead` without transferring ownership). |
| `DELETE /projects/{project_id}/members/{user_id}` | `projects.manage` | Removes member (protects current `owner_user_id` with `409 Conflict`) + notification. |
| `POST /projects/{project_id}/milestones` | `projects.write` + object write access | Creates delivery milestone with optional `due_date` and active-org `owner_user_id` + owner notification. |
| `PATCH /projects/{project_id}/milestones/{milestone_id}` | `projects.write` + object write access | Edits title/description/due_date/owner/status (`open` <-> `completed`). |
| `DELETE /projects/{project_id}/milestones/{milestone_id}` | `projects.write` + object write access | Detaches linked task `milestone_id` safely and removes milestone. |
| `POST /projects/{project_id}/tasks` | `projects.write` + `tasks` enabled | Creates project-linked task via canonical `create_task_internal`. |
| `POST /PATCH /DELETE /projects/{project_id}/comments...` | `projects.read` (+ author or `projects.manage` for edit/delete) | Project comment discussion with `is_edited` tracking. |

---

## 5. Authorization & Security

- **Object-Level Access (`accessible_project_clause`):** Callers without `projects.manage` can ONLY view projects where they are `owner_user_id` or listed in `project_members`.
- **Viewer Enforcement:** Members with `project_role == "viewer"` (who lack `projects.manage` / owner status) may view project details and add comments, but receive `403 AuthorizationError` on project edits, task creation/updates, and milestone changes.
- **Finance Redaction:** `ProjectFinancialContextRead` (`linked_invoices`, `total_invoiced`, `total_paid`, `outstanding_balance`) is returned **only** when `"finance" in tenant.enabled_modules and "finance.read" in tenant.permissions`.

---

## 6. Frontend Workspace (`/app/projects` & `/app/projects/[projectId]`)

- Wrapped in `<ModuleAccessGuard moduleCode="projects" permission="projects.read">`.
- **`/app/projects`**: Server-backed overview KPI cards, multi-filter toolbar (`search`, `status`, `priority`, `owner`, `member`, `customer`, `date_from`/`date_to`, `my_only`, `delayed_only`, sorting), **Project List** paginated `<DataTable>`, **Overview & Deadlines** (attention projects, upcoming/overdue milestones, recent activity), **Lifecycle Board** (transition-validated status columns), and **Create Project** modal with team multi-select.
- **`/app/projects/[projectId]`**: Breadcrumbs, status/priority/delayed/customer/deal/sale chips, closed-project lock banner with Reopen CTA, status transition selector, **Overview** tab (progress formula breakdown, tasks table + quick complete, milestone summary, recent activity), **Tasks** tab, **Milestones** tab (create/edit/complete/delete + owner/task stats), **Timeline** tab (honest chronological schedule from project dates, milestones, and tasks), **Members** tab (role management & removal), and **Activity & Finance** tab (discussion comments edit/delete, activity feed, `finance.read`-gated invoice ledger).
