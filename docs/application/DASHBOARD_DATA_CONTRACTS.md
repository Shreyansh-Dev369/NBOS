# NBOS Dashboard Data Contracts

**Document:** `docs/application/DASHBOARD_DATA_CONTRACTS.md`  
**Backend:** `apps/api/src/nbos/api/v1/dashboard.py`, `apps/api/src/nbos/services/dashboard_service.py`, `apps/api/src/nbos/schemas/dashboard.py`  
**Frontend:** `apps/web/src/lib/types.ts` (`DashboardSummaryRead`)

---

## 1. Aggregation Endpoint

`GET /api/v1/organizations/{org_id}/dashboard/summary?date_from=YYYY-MM-DD&date_to=YYYY-MM-DD`

- **Auth & Gate:** Requires authenticated session, active organization membership (`get_tenant_context`), and `org.read` permission.
- **Validation:** Inverted date ranges (`date_to < date_from`) return HTTP `422`.
- **Tenant & Permission Isolation:** Each top-level module section (`tasks`, `erp`, `crm`, `crm_highlights`, `finance`, `finance_highlights`, `projects`) is computed and returned **only** when BOTH:
  1. `<module_code>` is enabled in `OrganizationModule` (`tenant.enabled_modules`), AND
  2. Caller holds `<module_code>.read` in `tenant.permissions`.
  Disabled or unpermitted sections return `null` over the wire—never zeroed fake objects.

---

## 2. Response Schema Contracts

### `tasks` (`TaskDashboardSummary | null`)
- `counts`: `{ total, todo, in_progress, in_review, completed, overdue }`
- `my_open_count`, `my_due_today_count`, `my_overdue_count`, `my_completed_count` (UTC day calculations on caller's `assignee_user_id`)
- `recent_tasks`, `my_tasks`, `overdue_tasks` (up to 6 items each)

### `projects` (`ProjectDashboardSummary | null`)
- Derived strictly from projects passing `_require_project_access` / `list_projects` object-level RBAC (`projects.manage` OR owner OR `ProjectMember`).
- `total_projects`, `active_projects`, `completed_projects`, `delayed_projects_count`, `overdue_tasks_count`, `average_progress_percent` (computed from completed tasks or milestones on the server).
- `recent_projects` + `upcoming_milestones` (open milestones on accessible projects sorted by `due_date`).

### `crm` & `crm_highlights` (`CRMAnalyticsSummary | null`, `CRMDashboardHighlights | null`)
- `total_leads`, `qualified_leads`, `converted_leads`, `open_deals_count`, `open_pipeline_value`, `won_deals_count`, `won_deals_value`, `stages[]` (respects optional `date_from`/`date_to` window).
- `followups_due_count` (CRM-linked open tasks due within 3 days, counted only if `tasks` + `tasks.read` are also permitted), `recent_leads`, `recent_deals`, `recent_interactions`.

### `finance` & `finance_highlights` (`FinanceSummaryRead | null`, `FinanceDashboardHighlights | null`)
- All monetary outputs are serialized server-computed `Decimal(14, 2)` strings (no client floating-point arithmetic): `total_income`, `total_expenses`, `net_operating_difference`, `total_invoiced`, `cash_received`, `outstanding_balance`, `paid_invoices_count`, `overdue_invoices_count`, `monthly_trends[]`.
- `recent_transactions` (5 entries filtered by `date_from`/`date_to`) and `outstanding_invoices` (issued/partially paid with `balance_due > 0`).

### `erp` (`ERPOverviewSummary | null`)
- `products_count`, `customers_count`, `vendors_count`, `sales_count`, `sales_total`, `purchases_count`, `purchases_total`.

### `attention_items` (`DashboardAttentionItem[]`)
Deterministic priority queue sorted by severity (`danger` > `warning` > `info`) and due date:
- `overdue_invoice` / `unpaid_invoice` (`finance` + `finance.read`)
- `overdue_task` / `crm_followup` (`tasks` + `tasks.read`)
- `delayed_project` / `upcoming_milestone` (`projects` + `projects.read`, object-level filtered)

### `recent_activity` (`DashboardActivityItem[]`)
- Callers with `audit.read` receive humanized `AuditEvent` entries joined with actor `User.full_name`, scrubbed of any module record lacking `<module>.read`.
- Callers without `audit.read` receive merged recent operational activity exclusively from permitted modules (`TaskActivity`, accessible `ProjectActivity`, `CRMInteraction`)—never exposing security audit logs or restricted financial events.
