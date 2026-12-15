# NBOS Cross-Module Data Flow

NBOS Version 1 is built as an integrated business operating system rather than five isolated CRUD tools. Shared domain entities prevent duplicate data entry and preserve server-verified lineage across modules.

```text
  CRM Lead ──(POST /crm/leads/{id}/convert)──▶ CRMCompany + CRMContact + Canonical ERPCustomer
      │                                                                        │
      ├──(POST /crm/lead|deal/{id}/tasks)──▶ Shared Task (tasks) ◀─────────────┤
      │                                           ▲                            │
      │                                           │ (project_id / milestone_id)│
  CRM Deal ───────────────────────────────────────┼────────────────────────────┤
                                                  │                            │
  ERP Core (Products / Sales / Purchases) ◀───────┼── Customer / Product refs ─┤
      │                                           │                            ▼
  Finance (Invoices / Line Items / Payments) ─────┴──── references erp_customers.id
      ▲
      └── Project Management (projects.customer_id ──▶ erp_customers.id;
                              projects ◀── tasks.project_id)
```

---

## 1. CRM ↔ ERP Core (Canonical Customer Identity)

- `crm_leads` captures pre-qualified prospect data (`full_name`, `email`, `phone`, `company_name`, `source`, `status`).
- Converting a lead (`POST /api/v1/organizations/{org_id}/crm/leads/{lead_id}/convert`) requires both `crm` and `erp_core` modules to be enabled and executes inside a single database transaction:
  1. Creates or reuses an organization-scoped `CRMCompany` when `company_name` is supplied.
  2. Resolves or creates the canonical `ERPCustomer` record via `erp_service.find_or_create_customer_internal(...)` (matching lowercase `email` within `organization_id` to prevent duplicate customers).
  3. Creates a `CRMContact` linked to both `CRMCompany.id` and `ERPCustomer.id`.
  4. Persists conversion pointers (`converted_contact_id`, `converted_company_id`, `converted_erp_customer_id`, `converted_at`) on `CRMLead` and updates `status = "converted"`.
- **Idempotency:** Retrying conversion on an already-converted lead returns the existing `CRMContact`, `CRMCompany`, and `ERPCustomer` IDs with `already_converted = true` rather than creating duplicates.

---

## 2. CRM ↔ Shared Task Management

- Follow-up tasks for CRM Leads, Contacts, Companies, and Deals (`POST /api/v1/organizations/{org_id}/crm/{entity_type}/{entity_id}/tasks`) call `task_service.create_task_internal(...)` with `source_module="crm"`, `source_entity_type` (`lead` | `contact` | `company` | `deal`), and `source_entity_id`.
- No separate CRM task table exists; every follow-up appears simultaneously in:
  - `/app/tasks` (My Tasks, Team Tasks, Overdue, Completed, List & Kanban views),
  - `/app/crm/leads/{leadId}` and `/app/crm/deals/{dealId}` detail panels,
  - Assigned employee notifications (`notifications` with deep-link `/app/tasks/{id}`).
- Updating a CRM follow-up status on `/app/tasks` immediately updates its state in CRM record detail views and triggers overdue/completion dashboard metrics.

---

## 3. ERP Core ↔ Finance (Explicit Operational & Financial Separation)

- **Shared Customer & Vendor Entities:** Finance invoices (`finance_invoices.customer_id`) and income/expense transactions (`finance_transactions.customer_id`, `finance_transactions.vendor_id`) reference canonical `erp_customers` and `erp_vendors` records, with `ON DELETE RESTRICT` preventing deletion of counterparties with financial history.
- **Invoice-to-Sale Traceability:** Invoices may optionally link `erp_sale_id` (`finance_invoices.erp_sale_id -> erp_sales_records.id`, verified same-tenant), and invoice line items can reference `erp_products.id`.
- **Explicit Transaction Boundary Rule:** Creating an `ERPSaleRecord` or `ERPPurchaseRecord` marks `financial_status = "unbilled"` / `"unpaid"` by default and does **not** silently invent journal entries or invoice payments. Financial records and invoices are recorded explicitly under `finance.write` permissions, preserving clean audit accountability.
- **Payment-to-Income Synchronization:** Recording an invoice payment (`POST /finance/invoices/{invoice_id}/payments`) atomically creates both the `FinancePayment` row and a linked `FinanceTransaction` (`kind="income"`, `invoice_id`, `customer_id`), guaranteeing ledger totals match invoice cash receipts.

---

## 4. Project Management ↔ Shared Task Management & ERP Core

- Projects (`projects`) may optionally link a delivery customer (`customer_id -> erp_customers.id`).
- Project tasks (`POST /api/v1/organizations/{org_id}/projects/{project_id}/tasks`) invoke `task_service.create_task_internal(...)` and attach `project_id` and optional `milestone_id` (`tasks.project_id`, `tasks.milestone_id`).
- Completing or modifying a project task through `/tasks/{task_id}` updates the task inside `/app/projects/{projectId}`, logs task activity, and recalculates server-derived `progress_percent`, `completed_tasks`, and `overdue_tasks`.

---

## 5. Cross-Module Dashboard Analytics (`/dashboard/summary`)

- `GET /api/v1/organizations/{org_id}/dashboard/summary` aggregates real database records across `tasks`, `erp_core`, `crm`, `finance`, and `projects` inside a single server-authorized response.
- Each module summary block is returned **only if** both:
  1. `module_code in tenant.enabled_modules`, and
  2. `<module>.read in tenant.permissions`.
- Users lacking `finance.read` (e.g., default `employee` role) receive `finance: null` from the backend API and never receive financial figures over the wire.
