# NBOS V1 Cross-Module Workflows & Integration Architecture

CRM, ERP Core, Finance, Search, Dashboard, and Notifications operate on one shared tenant-scoped data graph without duplicating customer identities or business state.

---

## 1. Unified Identity Model

```
CRMLead ──[POST /crm/leads/{id}/convert]──>
  ├── CRMCompany (links erp_customer_id)
  ├── CRMContact (links company_id + erp_customer_id)
  ├── ERPCustomer (single canonical billing/operations customer)
  └── Optional CRMDeal (links company_id + contact_id + erp_customer_id)
        │
        ├──> ERPSaleRecord (references erp_customer_id + product_id)
        │       └──[POST /erp/sales/{id}/create-invoice]──>
        └──> FinanceInvoice (references erp_customer_id + optional erp_sale_id)
                └──[POST /finance/invoices/{id}/payments]──> FinanceTransaction (income)
```

---

## 2. Implemented & Verified End-to-End Business Workflows

1. **Workflow 1 — Lead to Customer & Deal (`CRM -> ERP Core`):**
   - Create lead (`POST /crm/leads`) with optional owner assignment notification.
   - Record typed interactions (`call`, `email`, `meeting`, `follow_up`, `note`) updating `last_activity_at` and schedule linked follow-up tasks (`crm/lead/{id}/tasks`).
   - Convert lead atomically (`POST /crm/leads/{id}/convert`): reuses matching or explicitly specified `CRMCompany` / `ERPCustomer`, creates Contact and Company links cleanly, sets lead `status="converted"`, prevents duplicate conversion on retries (`already_converted=True`), and optionally creates a linked Deal.
2. **Workflow 2 — Deal Pipeline to Customer Operations (`CRM -> ERP Core`):**
   - Move deal across pipeline stages via Kanban dropdown or Deal Detail bar (`PATCH /crm/deals/{id}`).
   - Moving to `Closed Won` updates `status="won"`, sets `closed_at`, inherits `erp_customer_id` from linked company/contact, and unlocks direct navigation to `/app/erp/customers/{erp_customer_id}` (Customer 360 hub).
3. **Workflow 3 — ERP Product & Sale Order to Invoice (`ERP Core -> Finance`):**
   - Record catalog item (`POST /erp/products`, tracked or service) and create sale (`POST /erp/sales`), automatically deducting stock when confirmed and appending an inventory movement entry.
   - Trigger `POST /erp/sales/{id}/create-invoice` (or `"Generate Invoice"` in UI) to build a linked `FinanceInvoice`, mark the sale `financial_status="invoiced"`, and view both the sale and invoice under the same Customer 360 profile.
4. **Workflow 4 — Invoice Lifecycle & Payments (`Finance -> Ledger -> Customer 360 -> Dashboard`):**
   - Create invoice as `draft` or `issued`; edit `draft` freely (`PATCH /invoices/{id}`); issue draft (`POST /invoices/{id}/issue`) to lock historical amounts; record partial payment and remaining settlement with `idempotency_key`; observe status transition `issued -> partially_paid -> paid`, cash-basis `FinanceTransaction` creation, updated Finance overview KPIs, Customer 360 outstanding AR (`0.00`), and AR Aging Report updates.
5. **Workflow 5 — Operational Attention & Notifications:**
   - Lead follow-up deadlines (`next_follow_up_at`), scheduled CRM tasks, and overdue Finance invoices populate `/dashboard/summary` `attention_items` strictly honoring module enablement and permissions (`finance.read`, `crm.read`, `tasks.read`).
   - `POST /crm/...` owner assignments and `POST /finance/notifications/sync-overdue` emit idempotent in-app notifications visible in the topbar Notification Center and `/app/notifications`.
6. **Workflow 6 — Permission-Aware Global Search:**
   - `/api/v1/organizations/{org_id}/search` indexes permitted searches across `lead`, `deal`, `contact`, `company`, `customer`, `product`, `sale`, `purchase`, `invoice`, `payment`, `project`, and `task`, returning direct deep links (`/app/erp/customers/{id}`, `/app/crm/contacts/{id}`, `/app/erp/sales/{id}`, etc.) gated strictly by enabled modules and RBAC permissions.
