# NBOS Version 2.1 — Security & Data Integrity Retest

**Date:** 2026-12-25  
**Scope:** Multi-tenant isolation, RBAC enforcement, HR PII/documents, payroll visibility, inventory & warehouse transfers, procurement approval & return guards, supplier docs, helpdesk attachments & internal notes, CSV export permissions, audit redaction, storage isolation, rate limiting, and AI retrieval permissions.

---

## 1. Security Defects Found & Fixed in Prompt 11

| Severity | Finding | Fix Applied | Regression Test |
|---|---|---|---|
| **High** | CRM deal `POST /deals/{deal_id}/reserve-stock` and `release-stock` initially required only `crm.read` alongside `inventory.write`. | Tightened both routes in `apps/api/src/nbos/api/v1/crm.py` to require `crm.write` (and `inventory.write` + enabled `crm`/`inventory`/`warehouse` modules). | `test_crm_deal_inventory_reservation_lifecycle_and_security` (`crm.read`-only returns `403`). |
| **High** | Cross-tenant FK references were not validated on inventory `location_id`, procurement `product_id`/`warehouse_id`, supply chain `purchase_order_id`/`product_id`, and HRMS `designation_id`/`hiring_manager_employee_id`. | Added explicit `organization_id` ownership checks (`422`) in `inventory_service.py`, `procurement_service.py`, and `hrms_service.py`. | `test_v2_1_payroll_procurement_helpdesk_bi_and_ai_guards` (cross-tenant exception `422` + isolation suite). |
| **Medium** | Procurement `create_purchase_return` lacked PO status lock/guard and cumulative return qty cap; `create_quotation`/`select_quotation` allowed acting on non-open or already-awarded RFQs. | Locked PO row, restricted returns to `partially_received`/`received`/`closed` with product present and `cumulative_returned <= received_qty` (`409`); blocked quotations on non-open RFQs and re-selecting non-selected bids on awarded RFQs (`409`). | `test_v2_1_payroll_procurement_helpdesk_bi_and_ai_guards` & `test_v2_1_bi_department_breakdown_concurrency_and_returns_cap` (GRN 5 -> Return 3 OK -> Return 3 `409`). |
| **Medium** | `CRMDeal` allowed `auto_reserve_on_win=True` on non-tracked service products and allowed mutating `product_id`/`warehouse_id`/`product_quantity` while an active reservation existed. | Rejected non-tracked SKUs (`422`) and blocked allocation drift while an `active` reservation exists (`409`). | `test_crm_deal_inventory_reservation_lifecycle_and_security`. |
| **Medium** | Inactive payroll salary components could still be picked up in newly computed runs. | Skipped `if not c.is_active: continue` in `payroll_service.create_payroll_run`; filtered Adjustments modal to open periods and active compensations. | `test_v2_1_payroll_procurement_helpdesk_bi_and_ai_guards`. |
| **Medium** | HRMS UI gated document upload on `hr.employees.write` and showed `Docs` button unconditionally; confidential checkbox defaulted/rendered without `hr.employees.sensitive.read`. | Aligned UI strictly to `hr.documents.read` / `hr.documents.write` / `hr.employees.sensitive.read` (backend already enforced these permissions). | `apps/web/src/__tests__/v2-modules.test.tsx`. |
| **Low** | Copy-paste inventory fields leaked into `CRMCompanyRead` schema during draft V2.1 edits. | Removed erroneous fields from `schemas/crm.py` and `apps/web/src/lib/types.ts`. | `mypy`, `tsc`, `pytest`. |

**Unresolved Critical / High Defects:** `0`.

---

## 2. Controls Retested & Verified

- **Tenant isolation:** Multi-tenant PG16 tests verify direct API requests across separate synthetic organizations are rejected (`403`/`404`/`422`). All `120` ORM tables carry non-null `organization_id` FKs.
- **HR PII & Employee documents:** Redacted unless caller holds `hr.employees.sensitive.read` / `hr.documents.read`; confidential doc downloads enforce RBAC server-side.
- **Payroll visibility:** `payroll.read` required for runs/compensations/adjustments/BI; `payroll.payslips.self_read` restricts employees to their own issued payslips only.
- **Inventory & warehouse transfers:** `.with_for_update()` locking prevents negative stock and overselling races (`[200, 409]` on concurrent CRM deal auto-reserve).
- **Procurement approval bypass:** Self-approval / state bypass protections and RFQ/PO lifecycle guards verified on direct API calls.
- **Supplier docs & Helpdesk attachments (`file_storage.py`):** Extension allowlist, MIME prefix allowlist, 5 MB cap, UUID filenames, SHA-256 digest, `organization_id/` prefix check, and `Path.resolve().relative_to(root)` traversal guard.
- **Internal support note isolation:** Excluded from `/customer-view`, unauthorized roles, search results, and AI `get_helpdesk_summary` context.
- **CSV export permissions:** `bi.export` plus per-section read permissions required; formula-injection escaping active.
- **Audit event integrity (`audit_service.py`):** `_SENSITIVE_META_KEYS` recursively redacts credentials, salary/gross/net/compensation, bank/SSN/national_id/tax_id/PAN, and HR PII.
- **Dashboard & Global Search anti-leakage:** `dashboard_service.py` contains zero payroll numbers (`hr_employee` audit links safely suppressed because `hrms.read` is not a granted perm); `search_service.py` excludes PII, payroll, candidate private data, and internal notes.
- **Production rate limiting preserved:** `rate_limit_api_per_minute = 120` remained enabled throughout testing. Back-to-back Playwright runs legitimately triggered HTTP `429 Too Many Requests` at `10:02:00 UTC`; Playwright QA was adjusted to pace requests across 3 windows rather than disabling rate limiting.

---

## 3. Residual Low-Severity / Operational Observations

- None beyond documented external blockers (`BLK-01`..`BLK-04`) and the Finance aggregate ledger expense disclosure in `PROMPT_11_AI_AND_WORKFLOW_AUDIT.md`.
