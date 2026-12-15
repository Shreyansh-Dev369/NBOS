# NBOS Version 1 Business Rules

All business rules documented below are enforced on the server inside FastAPI service layers (`apps/api/src/nbos/services/`), never only in frontend forms.

---

## 1. Platform & Multi-Tenancy Rules

1. **Server-Derived Tenant Context:** Every organization-scoped endpoint resolves `organization_id` from the path against active `Membership` rows (`get_tenant_context`). Cross-tenant calls fail with `403` and emit an `audit_events` security record.
2. **Module Dependencies:**
   - `crm` depends on `tasks` and `erp_core`.
   - `finance` depends on `erp_core`.
   - `projects` depends on `tasks`.
   - Disabling a dependency while dependent modules remain enabled raises `409 Conflict` (`module_dependency_violation`). Disabling a module removes workspace access while preserving underlying database tables and rows non-destructively.
3. **Last-Owner Protection:** An organization must always retain at least one active member with role slug `owner`. Reassigning or suspending the sole active owner fails with `409`.

---

## 2. Shared Task Management Rules (`tasks`)

1. **Valid Statuses & Completion Lifecycle:** Statuses are `todo`, `in_progress`, `in_review`, `completed`, `cancelled`.
2. **Terminal Transition Guard:** Transitioning from `cancelled` to `in_review` or `completed` directly is rejected (`422`); tasks must first be reopened (`todo` or `in_progress`).
3. **Blocking Dependencies:**
   - Self-dependency (`task_id == depends_on_task_id`) is rejected (`422`).
   - Direct/transitive dependency cycles are rejected (`422`).
   - Marking a task `completed` while any blocking prerequisite task is not `completed` is rejected (`409`).
4. **Recurrence:** Completing a recurring task (`daily`, `weekly`, `monthly`) records completion timestamp and automatically schedules the next occurrence with reset status `todo`.
5. **Overdue Classification:** `is_overdue` is computed dynamically when `due_at < now(UTC)` and `status not in {"completed", "cancelled"}`.

---

## 3. ERP Core Operational Rules (`erp_core`)

1. **Unique Codes per Tenant:** Product `sku`, customer `customer_code`, vendor `vendor_code`, department `code`, sale `reference_number`, and purchase `reference_number` are unique per `organization_id`.
2. **Monetary & Quantity Precision:** Prices/totals use `Numeric(14, 2)` with `Decimal` `ROUND_HALF_UP`; stock quantities use `Numeric(14, 3)`. Floating-point arithmetic is prohibited.
3. **Transactional Stock Validation:**
   - Products with `track_inventory = true` cannot go below zero stock on stock adjustments or sales (`409` insufficient stock).
   - Every inventory-tracked purchase (`purchase_in`), sale (`sale_out`), or manual adjustment (`manual_in` / `manual_out`) creates an immutable `ERPInventoryMovement` ledger entry inside the same transaction.
4. **Foundational Boundaries:** NBOS Version 1 ERP provides operational records and atomic stock movement foundations; it does **not** implement multi-warehouse bins, MRP, or lot/serial manufacturing BOMs.

---

## 4. CRM Rules (`crm`)

1. **Default Pipeline Initialization:** Each organization lazily initializes a 6-stage default pipeline (`Qualification`, `Discovery`, `Proposal`, `Negotiation`, `Closed Won`, `Closed Lost`).
2. **Deal Stage Transitions:** Moving a deal stage via `PATCH /crm/deals/{deal_id}` validates the target stage belongs to the same organization/pipeline, sets `status` (`won` / `lost` / `open`) and `closed_at` automatically based on stage flags (`is_won`, `is_lost`), and records a timeline interaction.
3. **Transactional Lead Conversion:** Lead conversion (`POST /crm/leads/{lead_id}/convert`) requires `erp_core` enabled and is idempotent.

---

## 5. Finance Operations Rules (`finance`)

> **Scope Notice:** NBOS Finance is an operational income/expense, invoicing, and collections tracker—not a double-entry statutory tax compliance or general ledger system.

1. **Server-Only Monetary Calculations:** Client-submitted subtotals, taxes, totals, or balances are never trusted. `subtotal_amount`, `tax_amount`, `total_amount`, `amount_paid`, and `balance_due` are calculated strictly server-side with `Decimal` `ROUND_HALF_UP`.
2. **Sequential Invoice Numbering:** Generated sequentially per organization (`INV-0001`, `INV-0002`, ...) with `date` validation requiring `due_date >= issue_date`.
3. **Payment Allocation & Overpayment Guard:**
   - Payments cannot be applied to `draft` or `void` invoices (`409`).
   - Partial payments transition `issued` -> `partially_paid`; settling the remaining balance transitions -> `paid`.
   - Any payment amount exceeding `balance_due` is rejected (`409 overpayment_rejected`).
4. **Void Protection:** Invoices with `amount_paid > 0` cannot be voided (`409`); requires explicit `finance.approve` permission.
5. **Summary Cash vs. Receivable Distinction:** `FinanceSummaryRead` separates `total_invoiced` (sum of non-draft/non-void invoice totals), `cash_received` (sum of `amount_paid`), and `outstanding_balance` (sum of `balance_due`) alongside `total_income`, `total_expenses`, and `net_operating_difference`.

---

## 6. Project Management Rules (`projects`)

1. **Object-Level Membership Enforcement:**
   - Organization roles with `projects.manage` (e.g., `owner`, `admin`, `manager`) can view and manage all organization projects.
   - Other members with `projects.read` only list and access projects where they are `owner_user_id` or listed in `project_members`. Direct URL access by non-members returns `403`.
   - A member assigned project role `viewer` cannot mutate project details, milestones, or project tasks even if their organization role grants `projects.write` (`403`).
2. **Server-Derived Progress:**
   - Progress cannot be manually overridden by clients.
   - `progress_percent` is computed server-side from actual records:
     - If non-cancelled project tasks > 0: `round((completed_tasks / total_tasks) * 100)`.
     - Else if milestones > 0: `round((completed_milestones / total_milestones) * 100)`.
     - Else: `0`.
