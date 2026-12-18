# NBOS V1 — Connected Project & Task Cross-Module Workflows

> Documented against verified end-to-end flows in NBOS V1 Prompt 05.

---

## 1. Cross-Module Integration Matrix

| Source Module | Target / Surface | Integration Mechanism | Permission / Module Boundary |
| :--- | :--- | :--- | :--- |
| **CRM -> Projects** | Won `CRMDeal` -> `Project` | `POST /api/v1/organizations/{org_id}/crm/deals/{deal_id}/create-project` creates a delivery project carrying `customer_id`, `source_deal_id`, `owner_user_id`, and `target_end_date`. Returns `201 Created` initially and `200 OK` idempotently on repeats via `uq_projects_org_source_deal` + service check. `GET /crm/deals/{deal_id}` populates `linked_project`. | Requires `crm` & `projects` enabled, `"projects.write"` + `"crm.read"`. Rejects non-won deals with `422 ValidationError`. |
| **ERP Core -> Projects** | `ERPCustomer` 360 & `ERPSaleRecord` | `Project.customer_id` reuses canonical `ERPCustomer.id`; `Project.erp_sale_id` associates an operational sale. `GET /erp/customers/{id}` returns `projects[]`; `GET /erp/sales/{id}` returns `ERPSaleDetailRead.linked_projects[]` keeping project status distinct from sale/financial status. | Populated only when `"projects"` is enabled and caller has `"projects.read"`; subject to `accessible_project_clause`. |
| **Finance -> Projects** | Invoice & Receivables Context | `GET /projects/{project_id}` populates `financial_context` (`currency`, `total_invoiced`, `total_paid`, `outstanding_balance`, `invoices[]`) from linked `erp_sale_id` (or fallback `customer_id` invoices) with links to `/app/finance/invoices/{id}`. | Strictly redacted (`financial_context = None`) unless `"finance"` enabled AND `"finance.read"` in caller's permissions. |
| **Dashboard** | Executive Summary (`/app`) | `get_dashboard_summary` provides `TaskDashboardSummary` (`my_open_count`, `my_due_today_count`, `my_upcoming_count`, `my_overdue_count`, `my_blocked_count`, `my_completed_count`, 7-day org-timezone `completion_trend`) and `ProjectDashboardSummary` (`total`, `planned`, `active`, `on_hold`, `completed`, `cancelled`, `delayed_projects_count`, `overdue_tasks_count`, `overdue_milestones_count`, `average_progress_percent`, `upcoming_milestones`). | Respects module flags, `tasks.read`, `projects.read`, object-level project access, and non-admin task activity scoping (`accessible_task_clause`). |
| **Global Search** | Workspace Command Search | `global_workspace_search` returns matching Tasks (`accessible_task_clause`), Projects (`list_projects`), and Project Milestones (`accessible_project_clause` -> links to `/app/projects/{project_id}?tab=milestones`). Escapes SQL LIKE wildcards. | Enforces module enablement + object-level RBAC + tenant isolation. |
| **Notifications** | In-App Notification Bell & Inbox | Deduplicated in-app alerts via `create_notification_if_absent` using `Notification.dedup_key` for project owner/member additions, task assignments/reassignments, milestone assignments, and explicit deadline sync (`/tasks/notifications/sync-deadlines`, `/projects/notifications/sync-deadlines`). | Requires module `.read` permission on destination click; no fabricated external email/SMS/push delivery claims. |
| **Audit Trail** | Compliance Events | Project creation/updates/status transitions/deletion, member add/role-change/remove, milestone create/update/delete, and task create/update/delete/dependencies write to `AuditEvent` and entity activity streams inside DB transactions. | Restricted view (`audit.read`); redacted from restricted dashboard feeds. |

---

## 2. Database Integrity & Transaction Boundaries

- All multi-record writes (`create_project_internal` -> project + owner member + contributor members + activity + notification + audit; `create_project_from_deal` -> project + CRMInteraction + audit; `update_task` -> task + activity + project activity + notifications + audit) execute inside the same `AsyncSession` transaction before `session.commit()`.
- Partial unique index `uq_projects_org_source_deal` (`WHERE source_deal_id IS NOT NULL`) prevents concurrent duplicate project launches from the same won CRM deal at the PostgreSQL/SQLite index layer in addition to service-level checks.
- Foreign-key detachment & delete rules guarantee deleting a project sets `Task.project_id = None` and `Task.milestone_id = None`, deleting a milestone sets `Task.milestone_id = None`, and deleting a parent task cascades to its 1-level child subtasks (`ON DELETE CASCADE`) while rejecting deletion of any task that blocks downstream dependents (`409 Conflict`).
