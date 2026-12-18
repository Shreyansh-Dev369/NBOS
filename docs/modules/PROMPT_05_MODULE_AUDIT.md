# NBOS Prompt 05 — Project Management & Task Management Module Audit

**Repository:** `D:\NBOS`  
**Audit Date:** 2026-12-18  
**Baseline Commit:** `74343b17648ef0bdaad524f4dfdf988ecbbc243f` (after Prompt 03 `a1cd8ee2cca8dddbdfb156a9d78ee01a7d712dd1` & Prompt 04 `3a1ed7bde2471c3f17e09d0231f4f53ce57e2278`)  
**Baseline Verification Status:** `pytest` (`35 passed`), `vitest` (`12` files, `37 passed`).  
**PostgreSQL Host Check:** `psql`, `pg_isready`, `docker`, and `initdb` are not installed on the local Windows host; live PostgreSQL 16 + `pgvector` execution is configured in `.github/workflows/ci.yml`.

---

## 1. Existing Functionality

NBOS already ships foundational Project Management (`projects`, migration `0006`) and Shared Task Management (`tasks`, migration `0002`) modules wired into the modular monolith:

- **Shared Task Backbone (`tasks`):** Serves standalone operational tasks, CRM follow-up tasks (`source_module="crm"`), and project tasks (`source_module="projects"`, `project_id`, `milestone_id`).
- **Project Workspace (`projects`):** Provides tenant-scoped projects with unique codes, optional `ERPCustomer` links, object-level membership (`lead`, `contributor`, `viewer`), milestones, project tasks, comments, activity history, and server-derived completion percentage.
- **Cross-Module Shell & Intelligence:** Integrated into `NAVIGATION_REGISTRY`, `QuickCreateModal`, `/app/my-work`, `/app` executive dashboard (`TasksOverviewPanel`, `ProjectsOverviewPanel`, `AttentionCenter`), `global_workspace_search`, `NotificationPopover`, and AI read-only tools/action proposals (`ai/tools.py`, `services/ai_action_service.py`).

---

## 2. Existing Backend Capabilities

### Project Management (`db/models/projects.py`, `schemas/projects.py`, `services/project_service.py`, `api/v1/projects.py`)
- **Models:** `Project`, `ProjectMember` (`uq_project_member_user`), `ProjectMilestone`, `ProjectComment`, `ProjectActivity`.
- **Endpoints:**
  - `GET /projects` (supports `status`, `search`, `limit`, `offset`, object-level visibility filtering).
  - `POST /projects` (auto-generates `PRJ-XXXXXX` code if omitted, validates `start_date <= target_end_date`, validates org member `owner_user_id` and tenant `customer_id`, creates initial `lead` `ProjectMember`, records `ProjectActivity` + `AuditEvent`).
  - `GET /projects/{project_id}` (`ProjectDetailRead` with derived counts, members, milestones, tasks, comments, activities).
  - `PATCH /projects/{project_id}` (updates `name`, `description`, `status`, `owner_user_id`, `start_date`, `target_end_date`).
  - `POST /projects/{project_id}/members` (adds or updates role of org member, sends in-app notification).
  - `POST /projects/{project_id}/milestones` and `PATCH /projects/{project_id}/milestones/{milestone_id}`.
  - `POST /projects/{project_id}/tasks` (delegates to `create_task_internal`, sets `project_id` and optional `milestone_id`, records `ProjectActivity`).
  - `POST /projects/{project_id}/comments`.
- **Derived Progress Formula (`_compute_project_metrics`):**
  - Excludes `cancelled` tasks. If non-cancelled task count > 0, `progress_percent = round((completed_tasks / total_tasks) * 100)`. Else if milestones exist, `progress_percent = round((completed_milestones / total_milestones) * 100)`. Else `0`.

### Task Management (`db/models/tasks.py`, `schemas/tasks.py`, `services/task_service.py`, `api/v1/tasks.py`)
- **Models:** `Task`, `TaskLabel`, `TaskLabelLink`, `TaskComment`, `TaskActivity`, `TaskDependency` (`uq_task_dep_pair`, `ck_task_dep_no_self`).
- **Endpoints:**
  - `GET /tasks/labels`, `POST /tasks/labels`.
  - `GET /tasks` (`view`: `all|my|assigned|team|overdue|completed`, `status`, `priority`, `assignee_id`, `source_module`, `source_entity_id`, `label_id`, `search`, `sort_by`, `sort_dir`, pagination + `TaskSummaryCounts`).
  - `POST /tasks`, `GET /tasks/{task_id}`, `PATCH /tasks/{task_id}`, `DELETE /tasks/{task_id}`.
  - `POST /tasks/{task_id}/comments`.
  - `POST /tasks/{task_id}/dependencies` (with BFS transitive cycle detection) and `DELETE /tasks/{task_id}/dependencies/{dependency_id}`.
- **Lifecycle & Recurrence:** Guards `cancelled -> completed` (`409 ConflictError`), blocks completing tasks with incomplete `TaskDependency` blockers (`409 ConflictError`), blocks deleting tasks depended on by other tasks (`409 ConflictError`), spawns next recurring task (`daily`, `weekly`, `monthly`) on completion, and notifies assignee on create/reassign/comment.

---

## 3. Existing Frontend Capabilities

- **`/app/projects` (`apps/web/src/app/app/projects/page.tsx`):** KPI strip (`Visible Projects`, `Active Execution`, `Overdue Project Tasks`), search input + status select, `DataTable` showing code, title/lead/customer, status badge, progress bar + task/milestone/overdue counts, schedule, and create project modal.
- **`/app/projects/[projectId]` (`apps/web/src/app/app/projects/[projectId]/page.tsx`):** Summary card with status selector and derived progress bar, milestones list with toggle complete/reopen, project tasks list with complete/reopen, project discussion comments, project members panel with add member modal, and activity history.
- **`/app/tasks` (`apps/web/src/app/app/tasks/page.tsx`):** 5-metric strip, view tabs (`All Tasks`, `My Tasks`, `Team Tasks`, `Overdue`, `Completed`), search/priority/sort controls, List and 5-column Kanban board toggle with inline status `<Select>`, and Create Task dialog with label creation and recurrence.
- **`/app/tasks/[taskId]` (`apps/web/src/app/app/tasks/[taskId]/page.tsx`):** Form editing title/description/status/priority/assignee/due date, comments feed + post form, blocking dependencies manager, activity timeline, and delete dialog.
- **`/app/my-work` (`apps/web/src/app/app/my-work/page.tsx`):** 4-metric strip (`Assigned Open`, `Due Today`, `My Overdue`, `Accessible Projects`), `SectionTabs` (`Assigned to Me`, `Overdue`, `Completed`, `My Projects`), inline task completion, and `QuickCreateModal` integration.

---

## 4. Missing Workflows

1. **Project Lifecycle State Machine & Closure Guards:** No validation of allowed project status transitions (`planned`, `active`, `on_hold`, `completed`, `cancelled`, `archived`); completed/cancelled projects still silently accept new tasks, milestones, and edits.
2. **Project Overview, Filtering, Editing, Deletion/Archive & Member Management:**
   - No `GET /projects/summary` overview endpoint (current KPI strip only sums the loaded page).
   - Missing project filters (`priority`, `owner_user_id`, `member_user_id`, `customer_id`, `date_from`/`date_to`, `delayed_only`, `my_only`), sorting, and pagination UI.
   - No project edit dialog on `/app/projects/[projectId]`, no `DELETE /projects/{id}` endpoint despite `projects.delete` in `PERMISSION_CATALOG`, and no project member removal (`DELETE /projects/{id}/members/{user_id}`) or member role editing.
   - No Project Board view or Project Timeline view.
3. **Milestone Management Depth:** Missing milestone editing (description/owner), milestone deletion, milestone overdue detection, task-to-milestone association from task edit, and milestone completion activity/audit/notifications.
4. **Task Management Depth:**
   - Missing `"blocked"` status in `TaskStatus` and full state-transition matrix.
   - Missing `start_date`, `estimated_hours`, and subtasks (`parent_task_id`) with depth/cycle validation.
   - Missing `project_id` / `milestone_id` in `TaskCreate`, `TaskUpdate`, and `TaskRead` (tasks cannot be linked to projects from `/tasks`, `QuickCreateModal`, or `/my-work`, and Task Detail has no navigation link to its parent Project or Milestone).
   - Missing comment editing and deletion (`TaskComment` and `ProjectComment`).
   - Missing `created_by_me`, `upcoming`, and `attention` task views; missing `project_id`, `milestone_id`, `status`, `assignee_id`, `creator_id`, `label_id`, and due-date-range filters in `/app/tasks` UI; missing pagination controls and Calendar view.
   - Task Kanban board lacks drag-and-drop with optimistic rollback, lacks `"blocked"` column, and lacks accessible card movement controls beyond dropdown.
5. **Cross-Module Integration Workflows:**
   - No Won Deal → Project creation workflow (`CRMDeal` → `Project`).
   - No `ERPSaleRecord` linkage on `Project` and no Projects section in Customer 360 (`/app/erp/customers/[customerId]`) or Sale Detail (`/app/erp/sales/[saleId]`).
   - No permission-gated (`finance.read`) financial context on Project Detail linking to related invoices.
   - Milestones are absent from `global_workspace_search`.
   - Missing task/milestone deadline reminder notifications and project/task status/comment notification coverage.

---

## 5. Incomplete Functionality

- **`ProjectDetailPage` & `ProjectsPage`:** Customer name displays as plain text without linking to Customer 360; owner reassignment in `update_project` does not add/promote the new owner in `project_members`; milestone completion (`update_milestone`) records neither `ProjectActivity` nor `AuditEvent`; `ModuleAccessGuard` is missing on all `/app/projects*` and `/app/tasks*` routes.
- **`TasksPage`:** Search input only triggers on Enter or clicking `Filter`; `summary` counts in `TaskListResponse` omit `blocked` and `cancelled` and ignore object-level access.
- **`TaskDetailPage`:** Shows `blocked_by` dependencies, but not downstream `blocks` dependents; does not display `project`, `milestone`, `start_date`, `estimated_hours`, `labels`, or `subtasks`.
- **`MyWorkPage`:** Lacks upcoming tasks section and personal notifications digest; computes `todayIso` in browser UTC rather than workspace timezone.
- **Timezone & Date Consistency:** `dashboard_service.py` and `project_service.py` use `datetime.now(UTC).date()` rather than `Organization.timezone`; frontend mixes `toISOString()`, `T17:00:00Z`, and `toLocaleDateString()` instead of workspace date/timezone preferences.
- **Kanban / List Pagination:** Both `/app/projects` and `/app/tasks` hardcode `limit=100` without `<Pagination />`.

---

## 6. Data Model Limitations

1. `Project` lacks `priority` (`low | medium | high | urgent`), `source_deal_id` (FK -> `crm_deals.id`), and `erp_sale_id` (FK -> `erp_sales_records.id`), as well as composite query indexes for `owner_user_id`, `customer_id`, and `priority`.
2. `ProjectMilestone` lacks `owner_user_id` (FK -> `users.id`) and `due_date` query index.
3. `Task` lacks `start_date` (`Date`), `estimated_hours` (`Numeric(6, 2)`), and `parent_task_id` (self-referential FK -> `tasks.id`) for bounded subtasks, plus composite index `(organization_id, project_id)`.
4. `Notification` lacks an optional `dedup_key` column/index to guarantee idempotent deadline and status notifications even after prior alerts are read.

---

## 7. Permission and Security Concerns

1. **CRITICAL — Task Object-Level Authorization Bypass:** `list_tasks`, `get_task_detail`, `update_task`, `delete_task`, `add_task_comment`, `add_task_dependency`, `remove_task_dependency`, `global_workspace_search`, and the non-admin `TaskActivity` fallback in `dashboard_service.py` do **not** enforce project-level access when `Task.project_id` is set. A non-member employee without `projects.manage` who is denied `GET /projects/{id}` can currently read and modify tasks belonging to that confidential project via `/tasks` and `/search`.
2. **Project Viewer Enforcement on Task & Comment Writes:** Project members with `project_role="viewer"` can currently invoke `PATCH /tasks/{id}` and `POST /tasks/{id}/comments` on tasks inside that project even when they lack write access on the project.
3. **Project Owner Reassignment Privilege:** Any user with `projects.write` (including a `contributor`) can currently reassign `owner_user_id` in `PATCH /projects/{id}`, which should be restricted to `projects.manage` or the current project owner.
4. **`LIKE` Wildcard Escaping in `task_service.py`:** `list_tasks` line 320 uses raw `Task.title.ilike(f"%{search.strip()}%")` without `escape_like(..., escape="\\")`, unlike `project_service.py`, `crm_service.py`, and `search_service.py`.
5. **Cross-Module Link Authorization:** When surfacing `customer_id`, `source_deal_id`, `erp_sale_id`, or Finance invoice context on a project, backend responses and UI navigation must strictly enforce `erp_core.read`, `crm.read`, and `finance.read` plus module enablement so unauthorized project members never receive restricted data.

---

## 8. Integration Opportunities

1. **CRM Won Deal → Project Handoff:** `POST /crm/deals/{deal_id}/create-project` converts an explicit user action on a `won` deal into a delivery `Project` (carrying `customer_id`, deal title, and `source_deal_id` with idempotency protection against duplicate creation).
2. **Customer 360 & ERP Sale Linkage:** Expose authorized `projects` on `ERPCustomerDetailRead` and `ERPSaleRead`, and allow Projects to link optionally to `ERPCustomer` and `ERPSaleRecord` while keeping project delivery independent from sales fulfillment.
3. **Finance Visibility on Projects:** For callers with `finance` enabled and `finance.read`, display linked invoices and open AR context on Project Detail with direct links to `/app/finance/invoices/{id}`.
4. **Dashboard, Search & Notifications:** Enrich `ProjectDashboardSummary` and `TaskDashboardSummary` (status distribution, upcoming/delayed metrics, completion trends, object-scoped activity feed), index Milestones in `global_workspace_search`, and emit deduplicated in-app notifications for project ownership/membership changes, task lifecycle/comments, and approaching/overdue tasks and milestones.

---

## 9. Database Changes Required

Create one additive, backward-compatible Alembic migration **`0011_project_task_v1_workflows`** (down revision: `0010_crm_erp_finance_v1_enhancements`) using `op.batch_alter_table` for full SQLite + PostgreSQL 16 compatibility:

- `projects`:
  - `priority` (`String(16)`, `nullable=False`, `server_default="medium"`)
  - `source_deal_id` (`Uuid`, nullable, FK `crm_deals.id` `ON DELETE SET NULL`)
  - `erp_sale_id` (`Uuid`, nullable, FK `erp_sales_records.id` `ON DELETE SET NULL`)
  - Indexes: `ix_projects_org_owner`, `ix_projects_org_customer`, `ix_projects_org_priority`, `ix_projects_erp_sale_id`, and unique index `uq_projects_org_source_deal` (`organization_id`, `source_deal_id`)
- `project_milestones`:
  - `owner_user_id` (`Uuid`, nullable, FK `users.id` `ON DELETE SET NULL`)
  - Index: `ix_project_milestones_org_due`
- `tasks`:
  - `start_date` (`Date`, nullable)
  - `estimated_hours` (`Numeric(6, 2)`, nullable)
  - `parent_task_id` (`Uuid`, nullable, FK `tasks.id` `ON DELETE CASCADE`)
  - Indexes: `ix_tasks_org_project`, `ix_tasks_parent_task_id`
- `notifications`:
  - `dedup_key` (`String(160)`, nullable)
  - Index: `ix_notifications_dedup` (`organization_id`, `recipient_user_id`, `dedup_key`)

---

## 10. Implementation Plan

1. **Migration & ORM Models:** Update `projects.py`, `tasks.py`, `platform.py`, and author `0011_project_task_v1_workflows.py`; verify upgrade/downgrade on SQLite and offline PostgreSQL DDL.
2. **Phase 2 — Project Management Backend:** Implement project status transition state machine, closure guards, `priority`/`source_deal_id`/`erp_sale_id` validation, `GET /projects/summary`, filtered/sorted `GET /projects`, `DELETE /projects/{id}`, member role update & removal (`PATCH/DELETE /projects/{id}/members/{user_id}`), milestone editing/deletion/overdue & task linkage, comment edit/delete, and financial context gating (`finance.read`).
3. **Phase 3 — Task Management Backend:** Implement shared object-level task visibility helper (reused by `task_service`, `search_service`, and `dashboard_service`), `"blocked"` status + transition validation, `start_date`/`estimated_hours`/`parent_task_id` (max 1-level subtask nesting + cycle guard), unified `TaskCreate` with `project_id`/`milestone_id`, `blocks` + `blocked_by` dependency exposure, `created_by_me`/`upcoming`/`attention` views + project/milestone/creator/date-range filters, comment edit/delete, org-timezone-aware overdue/due-today semantics, and `escape_like`.
4. **Phase 4 — Cross-Module Integrations & Notifications:** Add `POST /crm/deals/{deal_id}/create-project`, Customer 360 & ERP Sale project linkages, enriched `dashboard_service` aggregates, Milestone search in `search_service`, and deduplicated task/project/milestone deadline and lifecycle notifications (`POST /projects/notifications/sync-deadlines` / `POST /tasks/notifications/sync-deadlines`).
5. **Phase 5 — Frontend Modules & UX:** Upgrade `/app/projects`, `/app/projects/[projectId]`, `/app/tasks`, `/app/tasks/[taskId]`, `/app/my-work`, `QuickCreateModal`, CRM Deal Detail, ERP Customer 360, ERP Sale Detail, and Dashboard panels using existing NBOS design tokens/primitives, `ModuleAccessGuard`, workspace timezone/date formatting, pagination, Kanban drag-and-drop + keyboard controls, Calendar view, and lightweight Project Timeline.
6. **Phase 6 — Testing, Visual QA, Postgres Check & Documentation:** Expand Pytest (`test_projects.py`, `test_tasks.py`, new cross-module/security tests), Vitest, and Playwright full-stack E2E tests; capture and inspect 19+ responsive & Light/Dark screenshots under `docs/qa/prompt-05/`; run all linters, typechecks, production build, and complete module documentation before committing.
