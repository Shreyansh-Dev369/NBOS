# NBOS Version 2.1 — V2 Completion Audit (Prompt 11)

**Audit Date:** 2026-12-25  
**Repository:** `D:\NBOS`  
**Branch:** `main` (ahead of `origin/main` by 6 commits; no push executed)  
**Verified Baseline Commit:** `9d30297` (`feat(v2): expand NBOS with enterprise operations modules (Prompt 10)`)

---

## 1. Baseline Verification

- `git log -n 3 --oneline` confirmed `HEAD` matched the expected baseline `9d30297`.
- When Prompt 11 inspection resumed, an uncommitted partial V2.1 working tree existed across 20 files plus migration `0019_v2_1_crm_deal_inventory.py` and `test_prompt11_v2_1_completion.py`. Every uncommitted diff was reviewed directly against backend APIs, RBAC rules, database invariants, and frontend components before finalizing.
- No V3 modules or unrelated features were started. Existing V1 modules and the generic non-statutory payroll architecture were preserved.

---

## 2. Prompt 10 Claim Verification & Gaps Found

Comparison of the 18 Prompt 10 reports (`docs/release/PROMPT_10_*.md`) against the live codebase and `nbos_qa` PostgreSQL 16 database identified the following items:

| Area | Prompt 10 Claim / Status | Actual V2.1 Finding & Action |
|---|---|---|
| Secondary UI workflows | Deferred in `PROMPT_10_KNOWN_LIMITATIONS.md` Section 3 | **Closed in V2.1** for HRMS docs & attendance corrections, Payroll components/adjustments/review/approval/payslip breakdown, Procurement RFQs/quotations/comparison/selection/returns/supplier docs, and Helpdesk attachments/SLA policies/escalation rules/internal-vs-customer separation. |
| Workflow D (CRM -> Inventory) | Deferred in `PROMPT_10_KNOWN_LIMITATIONS.md` | **Closed in V2.1** via migration `0019_v2_1_crm_deal_inventory`, explicit opt-in `auto_reserve_on_win`, row-locked atomic reservation & auto-release, and Deal detail UI. |
| QA vendor seed doc drift | `PROMPT_10_QA_LOGIN_AND_TEST_DATA.md` named `Precision Supplies Ltd` | **Drift corrected:** Actual `erp_vendors` row in `nbos_qa` is `VND-23470D` — `Apex Hardware Components Ltd`. |
| Copy-paste schema leak | Introduced during draft V2.1 edits | **Fixed:** Removed erroneous inventory fields (`product_id`, `warehouse_id`, `product_quantity`, `auto_reserve_on_win`, etc.) from `CRMCompanyRead` in both Pydantic (`schemas/crm.py`) and TypeScript (`lib/types.ts`). |
| BI department & CSV accuracy | BI reused module summaries | **Hardened & Defect Fixed in V2.1:** Added `procurement` to executive CSV export, added `HREmployee` department join filter to `attendance_breakdown` and `leave_breakdown`, fixed leave date-overlap filtering (`end_date >= date_from` and `start_date <= date_to`), **and** fixed 4 Prompt 10 UI field-name mismatches in `bi/page.tsx` (`total_expenses`, `outstanding_balance`, `open_pipeline_value`, `won_deals_value`) caught during manual Chrome screenshot review. |
| Security hardening during V2.1 audit | Backend RBAC passed Prompt 10 | **Tightened:** Upgraded CRM deal `reserve-stock`/`release-stock` from `crm.read` to `crm.write` (+ `inventory.write`), added cross-tenant org checks on inventory `location_id`, procurement `product_id`/`warehouse_id`, supply chain `purchase_order_id`/`product_id`, and HRMS `designation_id`/`hiring_manager_employee_id`, plus RFQ/PO state guards and return quantity caps. |
| Chart visual polish | V1/V2 UI verified | **Fixed:** Resolved SVG x-axis label edge clipping in `AreaTrendChart` (`026-11` / `2026-1`), widened `Dialog` with `size="xl"` so all 8 Payroll Review columns including `Net` render cleanly without horizontal clipping, and fixed Helpdesk queue filter wrapping. |

---

## 3. Module-by-Module Completion Matrix

| Module | Route | Backend API | Frontend UI | V2.1 Status |
|---|---|---|---|---|
| **HRMS** | `/app/hrms` | Complete (`employees`, `org-chart`, `teams`, `designations`, `documents`, `attendance`, `corrections`, `leave`, `recruitment`) | Directory search, org structure, attendance check-in/out + correction request/approval, leave, recruitment, employee document upload/download/access control | **Complete** (secondary config forms like leave type/policy creation remain API-only; noted in Known Limitations) |
| **Payroll** | `/app/payroll` | Complete (`rule-sets`, `components` CRUD/PATCH, `structures`, `compensations`, `periods`, `adjustments`, `runs` submit/decide/finalize, `payslips`) | Runs, Review (`xl` 8-column modal + approve/reject + rejection reason), Periods, Compensations, Components create/edit, Adjustments create, Rule Sets, Payslip breakdown modal | **Complete** (generic non-statutory model preserved; structure builder remains API-only) |
| **Inventory** | `/app/inventory` | Complete (SKU health, movements, reservations, reconciliations, `track_inventory` & `location_id` validation) | Stock health, movements, reservations, reconciliations, record movement modal | **Complete** |
| **Warehouse** | `/app/warehouse` | Complete (sites, zones/bins, balances, transfers dispatch/receive) | Warehouse sites, site stock levels, stock transfers | **Complete** (transfer creation modal remains API-only) |
| **Procurement** | `/app/procurement` | Complete (suppliers, docs, PR, RFQ, quotations, selection, PO, GRN, supplier invoices, returns) | Supplier search + docs upload/download, PR, RFQs create, quotation entry/comparison/selection (per-RFQ lowest bid), PO, GRN, supplier invoices, returns create (received POs only) | **Complete** (PR creation modal remains API-only) |
| **Supply Chain** | `/app/supply-chain` | Complete (incoming POs, shipments, exceptions with org ownership checks) | Summary KPIs, internal shipments (`internal_manual`), exceptions | **Complete** (honest manual tracking; no carrier API) |
| **Marketing** | `/app/marketing` | Complete (campaigns, segments, expenses, CRM attribution) | Campaigns create, KPIs, CRM attribution | **Complete** (no external ad/email/SMS channels; expense/segment forms API-only) |
| **Helpdesk** | `/app/helpdesk` | Complete (tickets, `customer-view`, attachments, SLA policies, escalation rules) | Ticket search/status filter, `SLA Overdue` badge, inspect modal with distinct customer vs internal note composer + attachments, Add SLA & escalation management | **Complete** (web/API only; no email/WhatsApp sync) |
| **Business Intelligence** | `/app/bi` | Complete (`overview`, `export` CSV incl. `procurement`) | Date + tenant-safe department filters, restricted payroll lock state, CSV export, live DB integrity note | **Complete** |
| **V1 Core Modules** | `/app`, `/app/my-work`, `/app/tasks`, `/app/crm`, `/app/erp`, `/app/finance`, `/app/projects`, `/app/ai/*`, `/app/roles`, `/app/team`, `/app/audit`, `/app/integrations`, `/app/modules`, `/app/settings` | Preserved + CRM deal inventory reservation routes | Preserved + Deal detail Inventory Reservation panel + `AreaTrendChart` x-axis fix | **Complete** |

---

## 4. API Surface Delta

- **Prompt 10:** `229` OpenAPI paths / `332` operations.
- **Prompt 11 (V2.1):** `233` OpenAPI paths / `336` operations (+4 paths / +4 operations: CRM deal `reserve-stock` and `release-stock`, Payroll `PATCH /components/{component_id}` / `GET /runs/{run_id}` updates, Procurement `POST /quotations/{quotation_id}/select` / `POST /returns`, BI `department_id` query parameter).
