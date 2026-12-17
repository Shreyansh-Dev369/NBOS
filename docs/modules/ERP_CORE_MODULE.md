# NBOS V1 ERP Core Module Architecture & Boundaries

**Module Code:** `erp_core`  
**Frontend Routes:** `/app/erp`, `/app/erp/customers/[customerId]`, `/app/erp/products/[productId]`, `/app/erp/sales/[saleId]`  
**Backend Router Prefix:** `/api/v1/organizations/{org_id}/erp`  
**Service & Models:** `apps/api/src/nbos/services/erp_service.py`, `apps/api/src/nbos/db/models/erp.py`, `apps/api/src/nbos/schemas/erp.py`

---

## 1. Documented V1 Operational Scope

ERP Core delivers focused V1 operational records and canonical master entities shared with CRM and Finance:

- **Canonical Customers (`erp_customers`):** Shared organization-scoped customer identity (`customer_code`, `name`, `email`, `phone`, `company_name`, `billing_address`, `tax_id`, `status`, `notes`) created directly in ERP or automatically via CRM Lead conversion. Never duplicated in Finance or CRM.
- **Products & Services Catalog (`erp_products`, `erp_inventory_movements`):** Physical items and services supporting `sku`, `name`, `item_type` (`product | service`), `category`, `unit`, `unit_price`, permission-gated `cost_price`, `currency`, `track_inventory`, `stock_quantity` (`Numeric(14, 3)`), and immutable inventory movement logs (`in | out | adjust`).
- **Operational Sales Orders (`erp_sales_records`):** Validated lifecycle (`draft -> confirmed -> fulfilled`, or `cancelled` prior to invoicing/settlement) with automatic stock deduction on confirmation and restock restoration upon cancellation of non-fulfilled sales. Supports one-click handoff to Finance invoicing (`POST /sales/{sale_id}/create-invoice`).
- **Vendors & Purchase Orders (`erp_vendors`, `erp_purchase_records`):** External vendor directory and procurement orders (`draft -> received` with automatic stock increase for tracked items, or `draft -> cancelled`).
- **Departments (`erp_departments`):** Internal operational cost centers attributable on sales and purchase orders.

**Explicit Scope Boundary:** Multi-warehouse bin locations, stock reservation holds, lot/serial traceability, payroll, and HRMS are **not** included in NBOS V1. Inventory movements track simple single-quantity adjustments (`erp_inventory_movements`) for `track_inventory=True` products.

---

## 2. Backend API Contracts & Authorization

| Endpoint | Method | Permissions / Dependencies | Notes |
|---|---|---|---|
| `/summary` | `GET` | `erp_core.read` | Date-filterable counts (`products`, `active_products`, `customers`, `active_customers`, `vendors`, `sales`, `unbilled_sales`, `draft_sales`, `purchases`) and Decimal totals |
| `/departments` | `GET / POST` | `erp_core.read` / `erp_core.write` | Department listing and creation |
| `/products`, `/products/{id}` | `GET / POST / PATCH` | `erp_core.read` / `erp_core.write` | `cost_price` is stripped to `None` unless user holds `erp_core.write` or `finance.read` |
| `/products/{id}/adjust-stock` | `POST` | `erp_core.write` | Adjusts `stock_quantity` (prevents negative stock) and appends `erp_inventory_movements` row |
| `/products/{id}/movements` | `GET` | `erp_core.read` | Paginated inventory movement history |
| `/customers`, `/customers/{id}` | `GET / POST / PATCH` | `erp_core.read` / `erp_core.write` | Customer 360 (`GET /customers/{id}`) returns ERP sales always; gates Finance (`invoices`, `payments`, totals) by `finance.read` and CRM (`crm_contacts`, `crm_deals`, `crm_interactions`) by `crm.read` |
| `/vendors`, `/vendors/{id}` | `GET / POST / PATCH` | `erp_core.read` / `erp_core.write` | Supplier CRUD and purchase history |
| `/sales`, `/sales/{id}` | `GET / POST / PATCH` | `erp_core.read` / `erp_core.write` | State transition validation (`draft -> confirmed -> fulfilled | cancelled`) |
| `/sales/{id}/create-invoice` | `POST` | `erp_core` + `finance` + `finance.write` | Generates canonical `FinanceInvoice` directly from ERP sale order and marks sale `invoiced` |
| `/purchases`, `/purchases/{id}` | `GET / POST / PATCH` | `erp_core.read` / `erp_core.write` | Transitions `draft -> received` (restocking tracked items) or `draft -> cancelled` |

---

## 3. Customer 360 Unified Hub

`/app/erp/customers/[customerId]` serves as the canonical cross-module profile page linking:
- Editable billing & tax metadata (`erp_customers`).
- Operational sales orders (`/app/erp/sales/[saleId]`).
- Permitted Finance invoices (`/app/finance/invoices/[invoiceId]`), payment receipts, and server-calculated outstanding AR balance, plus direct `Create invoice` routing.
- Permitted CRM contacts (`/app/crm/contacts/[contactId]`), deals (`/app/crm/deals/[dealId]`), and chronological CRM customer timeline.
