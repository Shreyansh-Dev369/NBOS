# NBOS Prompt 04 — CRM, ERP Core & Finance Repository Audit

**Repository:** `D:\NBOS`  
**Verified Starting Commit:** `a1cd8ee2cca8dddbdfb156a9d78ee01a7d712dd1`  
**PostgreSQL Tooling Host Check:** `psql`, `pg_isready`, `docker`, and `initdb` are not present on this Windows host; local runtime and Pytest use SQLite (`sqlite+aiosqlite`), while PostgreSQL 16 + `pgvector` execution is configured in `.github/workflows/ci.yml`.

---

## 1. What Already Works

### Platform & Security Foundation
- **Multi-Tenant Identity & Tenant Resolution:** Argon2id password hashing, `HS256` JWTs, SHA-256 rotating refresh sessions, CSRF token validation (`X-NBOS-CSRF`), rate limiting, and server-authoritative `get_tenant_context` (`Membership` + `Role` + `OrganizationModule`) in `apps/api/src/nbos/api/dependencies.py`.
- **Canonical Permission Catalog (`apps/api/src/nbos/domain/permissions.py`):** Already defines granular module permissions (`crm.read`, `crm.write`, `crm.delete`, `erp_core.read`, `erp_core.write`, `erp_core.delete`, `finance.read`, `finance.write`, `finance.approve`, `finance.delete`) mapped across four system roles (`owner`, `admin`, `manager`, `employee`) plus custom role creation.
- **Module Registry (`apps/api/src/nbos/domain/modules.py`):** Enforces dependency prerequisites (`crm` depends on `tasks`, `erp_core`; `finance` depends on `erp_core`; `projects` depends on `tasks`) and preserves tenant data cleanly when disabled (`403 module_disabled`).
- **Prompt 01–03 UI & Shell:** Established design tokens (`tokens.css`, `themes.css`), Light/Dark themes, obsidian `AppShell`, single-source `NAVIGATION_REGISTRY`, `OrganizationSwitcher`, `GlobalSearchBox`, `CommandMenu` (`Ctrl+K`), `NotificationPopover`, `/app/my-work`, `/app/notifications`, `/app/settings`, and role-aware `/app` Executive Dashboard.

### Existing Module Capabilities
- **CRM (`crm.py`, `crm_service.py`, migration `0004`):**
  - Default 6-stage sales pipeline (`Prospecting`, `Qualification`, `Proposal`, `Negotiation`, `Closed Won`, `Closed Lost`), leads CRUD (`list_leads`, `create_lead`, `get_lead_detail`, `update_lead`), contacts (`list_contacts`, `create_contact`), companies (`list_companies`, `create_company`), deals (`list_deals`, `create_deal`, `get_deal_detail`, `update_deal`), interactions (`CRMInteraction`), shared CRM follow-up tasks (`create_crm_followup_task`), idempotent lead conversion into `CRMCompany` + `CRMContact` + `ERPCustomer`, and `CRMAnalyticsSummary` endpoint.
  - Existing UI at `/app/crm` (Kanban pipeline + Leads/Deals/Contacts/Companies tables + create modal), `/app/crm/leads/[leadId]`, `/app/crm/deals/[dealId]`.
- **ERP Core (`erp.py`, `erp_service.py`, migration `0003`):**
  - Departments, products/services catalog with optional `track_inventory`, transactional `ERPInventoryMovement` stock adjustments/purchase receipts/sale deductions with negative-stock & oversell rejection (`409 ConflictError`), canonical `ERPCustomer` & `ERPVendor` models, `ERPSaleRecord` & `ERPPurchaseRecord`, and `ERPOverviewSummary`.
  - Existing UI at `/app/erp` with 6 tabs and creation dialogs + stock adjustment modal.
- **Finance (`finance.py`, `finance_service.py`, migration `0005`):**
  - Income/expense categories & ledger transactions, multi-line invoices (`INV-0001+`) with server-side `Decimal(14,2)` & `ROUND_HALF_UP` subtotal/tax/discount/total calculation, partial & final payments updating `amount_paid`, `balance_due`, `status` (`partially_paid`/`paid`), overpayment rejection (`409`), void guard preventing voiding paid invoices, linked `FinanceTransaction` income entries upon payment, CSV export, minimal `%PDF-1.4` invoice generation, and `FinanceSummaryRead` with monthly trends.
  - Existing UI at `/app/finance` and `/app/finance/invoices/[invoiceId]`.

---

## 2. What Exists But Is Incomplete

| Area | Current State | Gaps Identified Against Prompt 04 |
| :--- | :--- | :--- |
| **CRM Detail & Edit Coverage** | Only `/app/crm/leads/[leadId]` and `/app/crm/deals/[dealId]` exist | Missing lead editing UI (`owner`, `status`, `notes`, `job_title`, `next_follow_up_at`), lead archive/delete (`crm.delete`), contact & company detail/edit endpoints and pages (`/app/crm/contacts/[contactId]`, `/app/crm/companies/[companyId]`), deal editing & win/loss details (`probability`, `erp_customer_id`, `lost_reason`). |
| **CRM Overview & Follow-up Tracking** | Basic counts & stage pipeline in `CRMAnalyticsSummary` | Missing `new_leads`, `lost_deals_count`, honest `conversion_rate_percent`, `upcoming_followups_count`, `overdue_followups_count`, date range filters in `/crm/analytics` UI, and unified CRM Activities / Follow-ups view. |
| **Lead Conversion & Deal-to-Customer** | `convert_lead` converts unconditionally without optional deal creation | Should optionally support creating a deal during conversion or linking an existing company/ERP customer cleanly without duplicating entities; `CRMDeal` should also track `erp_customer_id` cleanly when linked or won. |
| **ERP Core Lifecycle & Customer 360** | Tables/create modals only; `erp/page.tsx` has no detail views or record edits | Missing `ERPProduct.cost_price` (with permission gating), `ERPProduct.unit`, customer/product/sale detail pages (`/app/erp/customers/[customerId]`, `/app/erp/products/[productId]`, `/app/erp/sales/[saleId]`), valid state transitions (`PATCH /erp/sales/{id}`, `PATCH /erp/purchases/{id}` with inventory adjustments), and Sale-to-Invoice handoff. |
| **Finance Draft Editing, Idempotency & AR Reports** | Invoices can be created, issued, paid, voided; CSV/PDF use direct `<a href>` links | Missing `PATCH /finance/invoices/{id}` (strictly for `draft` status edits only) and `DELETE /finance/invoices/{id}` (draft-only `finance.delete`), `sent_at` / `payment_terms` / `void_reason` audit metadata, payment `idempotency_key` deduplication, `GET /finance/payments`, `GET /finance/reports/receivables` (aging buckets & overdue customer balances), and authenticated fetch-blob CSV/PDF download. |
| **Cross-Module Search & Notifications** | Global search links Contacts/Companies to `/app/crm` and Customers/Products to `/app/erp`; only lead assignment notifies | Search `href`s should point to dedicated Contact, Company, Customer, Product, and Sale detail pages and include `FinancePayment` records. Notifications should trigger cleanly on lead assignment, deal assignment, follow-up assignment, invoice issuance, and payment recording without duplicates. |

---

## 3. Frontend Placeholders / Dead Controls Check

- `apps/web/src/app/app/erp/page.tsx`: Search state reloads only when pressing Enter or clicking Search; switching to `Sales` or `Purchases` tabs lacks row click-through or action links to inspect/advance operational records.
- `apps/web/src/app/app/finance/page.tsx`: `DateFrom`/`DateTo` inputs apply only to `transactions` tab and CSV `<a href>` ignores filters & in-memory Bearer tokens; no invoice `draft` creation option or `draft -> issue` editing flow in UI.
- `apps/web/src/app/app/crm/page.tsx`: `CRMContactRead` and `CRMCompanyRead` rows lack clickable links to detail views; Kanban stage updates reload the entire page without immediate optimistic state & rollback.

---

## 4. Security & Tenant-Isolation Review

1. **Tenant Scoping:** All core queries inspect `organization_id == tenant.organization_id`, and `TenantScopedRepository` is used consistently. Continue passing `TenantContext` derived exclusively from server JWT + DB membership.
2. **SQL `LIKE` Wildcard Escaping:** `crm_service.py`, `erp_service.py`, and `finance_service.py` previously interpolated raw `%` and `_` wildcards into `.ilike(...)`; must normalize using explicit `_escape_like(..., escape="\\")`.
3. **Product Cost Authorization:** Sensitive cost prices (`ERPProduct.cost_price`) must only be returned to callers holding `erp_core.write` or `finance.read`; read-only ERP viewers receive `null`.
4. **Financial Immutability:** Must strictly reject `PATCH` edits or line changes on non-draft invoices (`issued`, `partially_paid`, `paid`, `void`), enforce `amount <= balance_due` with DB transaction / `idempotency_key` deduplication, and require `finance.approve` to void.
5. **Authenticated Exports:** Replace unauthenticated `<a href>` downloads on CSV & PDF exports with credentialed `fetch` (`credentials: "include"` + Bearer header) creating temporary blob downloads.

---

## 5. Database & Migration Assessment

Add one surgical, additive, backward-compatible Alembic migration **`0010_crm_erp_finance_v1_enhancements`** (down revision: `0009_user_preferences`) compatible with both PostgreSQL 16 and SQLite:
- `crm_leads`: `job_title`, `next_follow_up_at`, `last_activity_at`, `is_archived`
- `crm_companies`: `email`, `erp_customer_id` (FK -> `erp_customers.id`, `ON DELETE SET NULL`)
- `crm_deals`: `probability`, `erp_customer_id` (FK -> `erp_customers.id`, `ON DELETE SET NULL`), `lost_reason`
- `erp_products`: `unit`, `cost_price` (`Numeric(14, 2)`, nullable)
- `finance_invoices`: `payment_terms`, `sent_at`, `sent_by_user_id`, `void_reason`, `voided_at`, `voided_by_user_id`
- `finance_payments`: `idempotency_key` + unique constraint `uq_finance_pay_org_inv_idem` (`organization_id`, `invoice_id`, `idempotency_key`)
- Composite query indexes on `(organization_id, status)`, `(organization_id, erp_customer_id)` where appropriate.

---

## 6. Phased Implementation Plan

1. **Migration & Schema Layer:** Update SQLAlchemy ORM models (`crm.py`, `erp.py`, `finance.py`) and write `0010_crm_erp_finance_v1_enhancements.py` with clean `upgrade()`/`downgrade()`.
2. **Phase 2 (CRM):** Expand `schemas/crm.py`, `services/crm_service.py`, `api/v1/crm.py` (`GET/PATCH/DELETE` leads/contacts/companies/deals, conversion with optional deal & dedup, pipeline stage & follow-ups analytics, activity feed, notifications) and frontend `/app/crm`, `/app/crm/leads/[leadId]`, `/app/crm/deals/[dealId]`, `/app/crm/contacts/[contactId]`, `/app/crm/companies/[companyId]`.
3. **Phase 3 (ERP Core):** Expand `schemas/erp.py`, `services/erp_service.py`, `api/v1/erp.py` (`cost_price` masking, customer 360 aggregation endpoint linking CRM + ERP + Finance when permitted, product detail, sale/purchase status state machine + stock adjustments, sale-to-invoice action) and frontend `/app/erp`, `/app/erp/customers/[customerId]`, `/app/erp/products/[productId]`, `/app/erp/sales/[saleId]`.
4. **Phase 4 (Finance):** Expand `schemas/finance.py`, `services/finance_service.py`, `api/v1/finance.py` (`PATCH/DELETE` draft-only invoices, `sent_at`/`void_reason`, payment `idempotency_key`, `GET /finance/payments`, `GET /finance/reports/receivables` with AR aging buckets, authenticated CSV/PDF exports) and frontend `/app/finance` & `/app/finance/invoices/[invoiceId]`.
5. **Phase 5 (Cross-Module Sync):** Update `navigation-registry.ts` breadcrumbs, `search_service.py` deep links + payments/sales/purchases search, `dashboard_service.py` aggregates/follow-ups, and deduplicated `notification_service` triggers.
6. **Phase 6–7 (Testing, Verification & Documentation):** Add thorough backend Pytest coverage, frontend Vitest suites, full-stack Playwright E2E workflows covering Workflows 1–6, capture & inspect all Visual QA screenshots under `docs/qa/prompt-04/`, complete module documentation under `docs/modules/`, attempt PostgreSQL verification check cleanly, and commit milestone.
