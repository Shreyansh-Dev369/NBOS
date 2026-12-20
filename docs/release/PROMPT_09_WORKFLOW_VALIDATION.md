# NBOS Version 1 — Prompt 09 Data Integrity & End-to-End Workflow Validation

**Verification Date:** 2026-12-20  
**Datasets Executed:**  
1. Persistent synthetic QA dataset in `nbos_qa` (`scripts/bootstrap_qa.py`)  
2. End-to-end Playwright specs (`8/8`) and backend PG16 integration suites (`57/57`)

---

## 1. Connected V1 Business Workflow Proof (`nbos_qa` Synthetic Dataset)

Every relationship, calculation, and dashboard metric observed in live browser screenshots matched server PostgreSQL records bit-for-bit:

1. **CRM Lead Creation & Interaction:** Created `Northwind Industrial Group`, open lead `Aarav Mehta`, discovery call interaction, and `tasks.write`-guarded high-priority follow-up task (`Send Q1 implementation timeline to Aarav Mehta`).
2. **Lead Conversion & Won Deal:** Created qualified lead `Clara Lindqvist` (`Meridian Research Labs`) -> `convert_lead` (`Conversion Rate: 50.00%`, `1 converted / 2 leads`) -> auto-created Contact + Canonical ERP Customer (`Clara Lindqvist`, `clara@meridian-labs.example`) + Deal `Meridian NBOS Enterprise Deployment` (`USD 24,000.00` in `Closed Won`).
3. **CRM-to-Project Handoff & Milestones:** Launched linked delivery project `Meridian NBOS Onboarding` + milestone `Production Cutover Readiness`, plus internal project `Internal Q4 Finance Reconciliation` (`2` active projects; `1` delayed; `25%` derived progress).
4. **Shared Tasks, Subtasks & Dependencies:** Created `5` tasks across projects and AI approval:
   - `Configure chart of accounts and AR rules` (`in_progress`) + completed subtask `Import baseline SKU prices`.
   - `Sign off UAT receivables report` (`todo`, overdue) **blocked** by `t_kickoff` (`blocked` dependency indicator verified in UI).
5. **ERP Catalog, Stock Movements, Procurement & Sale:**
   - Created `NBOS-EDGE-100` (`NBOS Edge Gateway Appliance`, base stock `25.000`, price `USD 1,250.00`, cost `USD 780.00`).
   - Warehouse adjustment (`+5.000` -> `30.000`), received purchase order (`4.000` units @ `USD 780.00` = `USD 3,120.00` procurement spend -> `34.000`), confirmed sale `SAL-64CD65` (`2.000` units @ `USD 1,250.00` = `USD 2,500.00` -> final stock `32.000`).
6. **Sale-to-Invoice Handoff, Sales Tax & Idempotent Payment:**
   - Issued `INV-0001` linked to `SAL-64CD65`: `2 * 1,250.00 = 2,500.00` + `10% tax_rate_percent (250.00)` = **`USD 2,750.00`**.
   - Recorded partial bank-transfer payment `WIRE-QA-001` (`USD 1,000.00`, `idempotency_key="qa-init-payment-1"`), leaving `INV-0001` partial balance `USD 1,750.00`.
   - Issued overdue invoice `INV-0002` (`Northwind Industrial Billing`, `USD 3,200.00`).
   - Recorded general ledger income (`USD 6,000.00`) and expense (`USD 1,450.00`).
7. **Deterministic Accounting & Dashboard Reconciliation (`02-dashboard.png`, `05-finance.png`):**
   - `Total Invoiced`: `$2,750.00 + $3,200.00 = USD 5,950.00`
   - `Cash Received`: `USD 1,000.00`
   - `Outstanding AR`: `$5,950.00 - $1,000.00 = USD 4,950.00` (`1` overdue invoice `USD 3,200.00`)
   - `Ledger Income`: `$6,000.00 + $1,000.00 = USD 7,000.00`
   - `Ledger Expenses`: `USD 1,450.00` -> `Net Operating`: **`USD 5,550.00`**
8. **RAG Knowledge, Governed Actions & Workflow Automation:**
   - Created `NBOS V1 Operational SOPs` collection + handbook note; staged pending action `Create follow-up task for Net-30 invoice review` + executed action `QA Verified Approved AI Task`; executed `Auto-Triage New High-Value Deals` workflow producing `Deal Won` notification (`3` unread alerts shown cleanly in top bar).

---

## 2. Transactional Integrity & Invariant Guards Verified in Tests

- Row locking (`.with_for_update()`) on `ERPProduct` and `FinanceInvoice` prevents negative stock races or duplicate payments (`test_prompt09_release_qa.py`).
- Voiding `"draft"` invoices blocked (`409`); cancelling `"received"` purchases with recorded financial impact blocked (`409`).
- Reopening `"won"` deals that already spawned a linked delivery project blocked (`409`).
- Failed downstream side effects during `approve_and_execute_action` roll back CRM mutations (`len(interactions) == 0`) with zero partial data committed.
- Idempotency key tampering (`payload_sha256` mismatch) rejected with HTTP `409`.
