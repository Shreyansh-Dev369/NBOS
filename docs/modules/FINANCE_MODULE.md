# NBOS V1 Finance Module Architecture & Contracts

**Module Code:** `finance`  
**Frontend Routes:** `/app/finance`, `/app/finance/invoices/[invoiceId]`  
**Backend Router Prefix:** `/api/v1/organizations/{org_id}/finance`  
**Service & Models:** `apps/api/src/nbos/services/finance_service.py`, `apps/api/src/nbos/db/models/finance.py`, `apps/api/src/nbos/schemas/finance.py`

---

## 1. Accounting Principles & Integrity Controls

- **Server-Authoritative `Decimal` Arithmetic:** All monetary values are stored in SQL `Numeric(14, 2)` and quantities in `Numeric(14, 3)`, calculated server-side in Python `Decimal` with `ROUND_HALF_UP`. Frontend previews are advisory only and never persisted.
- **Explicit Distinction Between Accounting Concepts:**
  - **Total Invoiced (`total_invoiced`):** Sum of `total_amount` on active non-draft, non-void invoices (`issued`, `partially_paid`, `paid`). Draft and voided invoices are excluded.
  - **Cash Received (`cash_received`):** Sum of `amount_paid` collected from `finance_payments` across active invoices.
  - **Outstanding Receivables (`outstanding_balance`):** Remaining `balance_due` across `issued` and `partially_paid` invoices.
  - **Ledger Income & Expenses (`total_income`, `total_expenses`):** Cash-basis entries recorded in `finance_transactions`. Recording a payment on an invoice automatically inserts a linked `income` ledger transaction (`invoice_id`).
- **Draft vs Finalized Immutability:**
  - Only `draft` invoices may be edited (`PATCH /invoices/{id}`) or deleted (`DELETE /invoices/{id}`).
  - Once `issued` (either at creation or via `POST /invoices/{id}/issue`), amounts, line items, and dates become immutable (`409 Conflict` on mutation attempts).
  - Corrections to finalized unpaid invoices use controlled voiding (`POST /invoices/{id}/void` with `void_reason`, requiring `finance.approve` and zero recorded payments).
- **Idempotent Payment Recording:** `POST /invoices/{id}/payments` supports client `idempotency_key` enforced via unique index `uq_finance_pay_org_inv_idem` (`(organization_id, invoice_id, idempotency_key)`), validates `0 < amount <= balance_due`, uses row-level locking on PostgreSQL, and atomically updates invoice status (`partially_paid` or `paid`), `balance_due`, and linked cash ledger entry inside one database transaction.
- **Honest Gateway Boundary:** `record_invoice_payment` records manual settlement entries (`bank_transfer`, `card`, `cash`, `upi`, `other`) for bookkeeping; NBOS V1 does **not** connect to live bank APIs or card payment processors.

---

## 2. Backend API Endpoints

| Endpoint | Method | Permission | Function |
|---|---|---|---|
| `/summary` | `GET` | `finance.read` | Date-filtered `total_income`, `total_expenses`, `net_operating_difference`, `total_invoiced`, `cash_received`, `outstanding_balance`, status counts, monthly trends |
| `/reports/receivables` | `GET` | `finance.read` | Live AR aging report (`Current`, `1-30 days overdue`, `31-60 days overdue`, `60+ days overdue`), overdue invoice list, and customer AR summary |
| `/categories` | `GET / POST` | `finance.read` / `finance.write` | Income/expense categories |
| `/transactions` | `GET / POST / PATCH` | `finance.read` / `finance.write` | Paginated ledger entries filtered by `kind`, `customer_id`, dates, `search` |
| `/export/transactions.csv` | `GET` | `finance.read` | Authenticated CSV stream using same tenant/filter bounds |
| `/payments` | `GET` | `finance.read` | Paginated organization payment history filtered by `customer_id`, `method`, `search` |
| `/invoices` | `GET / POST` | `finance.read` / `finance.write` | List/filter invoices (`status`, `customer_id`, `overdue_only`, `search`) and create draft or issued invoice |
| `/invoices/{id}` | `GET / PATCH / DELETE` | `finance.read` / `finance.write` / `finance.delete` | Detail view, draft-only edit, draft-only delete |
| `/invoices/{id}/issue` | `POST` | `finance.write` | Transitions `draft -> issued`, records `sent_at` & `sent_by_user_id` |
| `/invoices/{id}/void` | `POST` | `finance.approve` | Transitions unpaid finalized invoice to `void` with `void_reason` and `voided_at` |
| `/invoices/{id}/payments` | `POST` | `finance.write` | Records transactional payment with idempotency protection |
| `/invoices/{id}/pdf` | `GET` | `finance.read` | Authenticated PDF binary stream |
| `/notifications/sync-overdue` | `POST` | `finance.write` | Scans overdue invoices and emits deduplicated in-app notifications (`notif_source_key`) |

---

## 3. Invoice Status State Machine

```
draft ──[PATCH / DELETE allowed]──> (edited or deleted)
draft ──[POST /issue]──> issued (sent_at recorded; amounts locked)
issued ──[POST /payments, partial]──> partially_paid
issued ──[POST /payments, full]──> paid
partially_paid ──[POST /payments, final]──> paid
issued ──[POST /void (amount_paid == 0)]──> void
```
