# NBOS V1 — Task Management Module

> Documented against live codebase implementation for NBOS V1 Prompt 05.

---

## 1. Purpose & Unified Architecture

Task Management (`tasks`) powers both standalone operational execution and structured project delivery through a single canonical database model (`Task`) and shared creation/update service (`create_task_internal`, `update_task` in `apps/api/src/nbos/services/task_service.py`).

- **Single Entry Contract:** Every UI entry point—`/app/tasks`, `/app/my-work`, `/app/projects/[projectId]`, Quick Create (`Ctrl+K` / header), and CRM follow-ups—persists through `create_task_internal`.
- **Supported Task Contexts:**
  - Standalone personal/operational tasks (`source_module = "tasks"`, `project_id = None`).
  - Project deliverables (`project_id`, optional `milestone_id`).
  - Subtasks (`parent_task_id`, capped strictly at 1 level deep).
  - CRM follow-ups (`source_module = "crm"`, `source_entity_type`, `source_entity_id`).

---

## 2. Data Model (`apps/api/src/nbos/db/models/tasks.py` & Migration `0011`)

- **`tasks`**:
  - Core fields: `id`, `organization_id`, `title`, `description`, `status`, `priority` (`low`, `medium`, `high`, `urgent`), `start_date`, `due_at`, `completed_at`, `estimated_hours` (`Numeric(6, 2)`), `assignee_user_id`, `created_by_user_id`, `recurrence_rule`.
  - Project/hierarchy fields: `project_id` (`projects.id`, `ON DELETE SET NULL`), `milestone_id` (`project_milestones.id`, `ON DELETE SET NULL`), `parent_task_id` (`tasks.id`, `ON DELETE CASCADE`).
  - Polymorphic link fields: `source_module`, `source_entity_type`, `source_entity_id`.
- **`task_comments`**: author comments with `updated_at` and `is_edited` calculation.
- **`task_activities`**: chronological task audit feed (`task.created`, `task.assigned`, `task.status_changed`, `task.commented`, `task.comment_edited`, `task.comment_deleted`, `task.dependency_added`, `task.dependency_removed`, plus synced `ProjectActivity` records on project tasks).
- **`task_dependencies`**: directional blocking graph (`task_id` depends on `depends_on_task_id`, `UniqueConstraint` preventing duplicates).
- **`task_labels` & `task_label_links`**: organization-scoped color labels.

---

## 3. Lifecycle State Machine & Blocking Rules

Implemented in `_VALID_TASK_TRANSITIONS` (`apps/api/src/nbos/services/task_service.py`):

| Current Status | Allowed Next Statuses |
| :--- | :--- |
| `todo` | `in_progress`, `in_review`, `blocked`, `completed`, `cancelled` |
| `in_progress` | `todo`, `in_review`, `blocked`, `completed`, `cancelled` |
| `in_review` | `todo`, `in_progress`, `blocked`, `completed`, `cancelled` |
| `blocked` | `todo`, `in_progress`, `cancelled` |
| `completed` | `todo`, `in_progress`, `in_review` |
| `cancelled` | `todo`, `in_progress` |

- **Enforcement:**
  - Transitions outside the state table return `409 Conflict` (including attempts to jump directly from `blocked` to `completed` without unblocking first).
  - Completing a task while any upstream dependency in `task_dependencies` has `status != "completed"` raises `409 Conflict`.
  - Mutating tasks linked to a closed project (`completed`, `cancelled`, `archived`) raises `409 Conflict`.
  - Adding a blocking edge runs BFS reachability across organization dependencies and rejects self-loops or circular cycles (`409 Conflict`).

---

## 4. Organization Timezone & Due-Date Semantics

Implemented in `apps/api/src/nbos/services/_helpers.py` (`safe_zoneinfo`, `org_today`) + `apps/web/src/lib/project-task-utils.ts` (`isoToOrgDateKey`, `orgDateInputToDueIso`):

- **Server Source of Truth:** `TenantContext.organization_timezone` is loaded from `Organization.timezone` (`UTC` fallback).
- **Overdue Calculation:** A task is overdue **only** when `status not in {"completed", "cancelled"}` AND `due_at < now_utc`. Historical due dates on completed/cancelled tasks NEVER count toward overdue totals or overdue views.
- **Due Today & Upcoming (7d):** Calendar date comparisons (`view=upcoming`, `summary.due_today`, `summary.upcoming`, dashboard KPIs, deadline notifications) convert `due_at` into `ZoneInfo(organization_timezone)` so client calendar cells and backend counts always agree.
- **Deadline Alignment on Input:** Date-only inputs from UI forms (`YYYY-MM-DD`) are converted to `17:00` local time in the organization's timezone before UTC ISO serialization.

---

## 5. Subtasks & Comments Decisions

- **Subtasks (1-Level Nesting):**
  - Creating a child task with `parent_task_id` inherits or validates matching `project_id` and rejects depth >= 2 (`ValidationError`, 422), preventing cycles and unbounded recursive tree queries.
  - Parent tasks return live `subtask_count`, `completed_subtask_count`, and full `subtasks` array on `GET /tasks/{task_id}`.
- **Comments:**
  - Supports create (`POST /tasks/{id}/comments`), author-only edit (`PATCH /tasks/{id}/comments/{comment_id}` returning `403` for non-authors), and delete (`DELETE`, author or `tasks.delete`).

---

## 6. Object-Level RBAC & Visibility

- **Non-Project Tasks:** Accessible to users with `tasks.read` in the organization.
- **Project-Linked Tasks (`Task.project_id != None`):** Filtered across `GET /tasks`, `GET /tasks/{id}`, `GET /search`, and non-admin `GET /dashboard/summary` by `accessible_task_clause(tenant)`:
  - Callers without `projects.manage` can access project-linked tasks **only** if they are the project owner, a `project_members` entry, the task's `assignee_user_id`, or `created_by_user_id`.
  - Project members with `project_role == "viewer"` (lacking `projects.manage` or project ownership) are denied task edits with `403 AuthorizationError`.

---

## 7. API Endpoints (`/api/v1/organizations/{org_id}/tasks`)

| Method & Path | Permission | Description |
| :--- | :--- | :--- |
| `GET /tasks` | `tasks.read` | Views: `all`, `my`, `assigned`, `created_by_me`, `team`, `upcoming`, `overdue`, `completed`, `attention`. Filters: `status`, `priority`, `assignee_id`, `creator_id`, `project_id`, `milestone_id`, `source_module`, `source_entity_id`, `label_id`, `due_from`, `due_to`, `search`. Priority sort uses rank (`urgent > high > medium > low`). |
| `POST /tasks` | `tasks.write` | Creates task, links project/milestone/parent_task/labels, emits deduplicated assignment notification (`Notification.dedup_key`). |
| `POST /tasks/notifications/sync-deadlines` | `tasks.read` | Scans accessible open tasks due within 24h or overdue and records per-day deduplicated notifications (`task-overdue:{id}:{today}` / `task-due-soon:{id}:{today}`). |
| `GET /tasks/{task_id}` | `tasks.read` + object access | Returns full `TaskDetailRead` (`comments`, `activities`, `blocked_by`, `blocks`, `subtasks`). |
| `PATCH /tasks/{task_id}` | `tasks.write` + object write access | Updates task, validates transitions & blockers, updates project progress, syncs `ProjectActivity`, notifies assignee. |
| `DELETE /tasks/{task_id}` | `tasks.delete` + object write access | Rejects tasks with downstream dependents (`409`), cascades child subtasks (`ON DELETE CASCADE`), records audit event, deletes task. |
| `POST/PATCH/DELETE /tasks/{task_id}/comments...` | `tasks.write` (+ ownership checks) | Manage chronological task comments. |
| `POST/DELETE /tasks/{task_id}/dependencies...` | `tasks.write` + object write access | Manage blocking edges with BFS circularity detection. |
| `GET/POST /tasks/labels` | `tasks.read` / `tasks.write` | List and create task labels. |

---

## 8. Frontend Views (`/app/tasks`, `/app/tasks/[taskId]`, `/app/my-work`)

- **`/app/tasks`**: Wrapped in `<ModuleAccessGuard moduleCode="tasks" permission="tasks.read">`. Features KPI strip, 8 view tabs, full multi-filter & sort toolbar, **List view** (`<DataTable>` + `<Pagination>`), **Kanban view** (5 status columns including `Blocked`, HTML5 drag-and-drop with optimistic rollback on rejection + keyboard `<Select>` per card), **Calendar view** (month grid aligned to organization timezone with clickable task chips), and unified **Create Task** modal with project-scoped milestone picker.
- **`/app/tasks/[taskId]`**: Inline detail editor (title, description, priority, assignee, project, milestone, start date, due date, estimated hours), status transition control, clickable Project & Parent Task breadcrumbs, 1-level Subtasks panel with quick toggle & add form, bidirectional Blocking Dependencies (`Blocked By` + `Blocking Downstream`), author-scoped comment edit/delete, and activity history.
- **`/app/my-work`**: Role-safe personal hub backed by live `/tasks` and `/projects` queries: `Assigned to Me`, `Due Today & Overdue`, `Upcoming (7d)`, `Completed`, `My Projects`, and `Notifications` (with inline unread marker, `Mark read`, and `"Check deadline alerts"` button).
