# NBOS Version 2.1 — Advanced BI Validation

**Date:** 2026-12-25  
**Backend:** `apps/api/src/nbos/services/bi_service.py`, `apps/api/src/nbos/api/v1/bi.py`  
**Frontend:** `apps/web/src/app/app/bi/page.tsx`

---

## 1. Validation Checklist Results

| Check | Status | Verification Evidence |
|---|---|---|
| Live DB records only (no static demo numbers) | **PASS** | `bi_service.py` delegates to canonical module query services (`finance`, `crm`, `erp_core`, `projects`, `tasks`, `hrms`, `payroll`, `inventory`, `warehouse`, `procurement`, `supply_chain`, `marketing`, `helpdesk`) against PostgreSQL 16. UI renders explicit `Data Source:` integrity banner returned by the API. |
| Date filters (`date_from`, `date_to`) | **PASS** | Passed consistently to overview and CSV export endpoints. Fixed leave date-overlap check in V2.1 to `end_date >= date_from` and `start_date <= date_to` so multi-day leaves spanning a range boundary are counted accurately. |
| Tenant-safe department filters (`department_id`) | **PASS** | Validates `department_id` belongs to `tenant.organization_id`. V2.1 added `HREmployee` department join filter to `attendance_breakdown` and `leave_breakdown` so department-scoped counts never include other departments. Cross-tenant `department_id` returns `422`. |
| Permission-restricted sections & payroll protection | **PASS** | Sections lacking module enablement or caller read permission return `null` and appear in `restricted_or_disabled_sections`. Payroll summary is omitted unless `payroll` is enabled and caller holds `payroll.read`; UI displays lock notice (`Restricted — requires payroll.read and enabled Payroll module`). |
| Empty dataset honesty | **PASS** | Returns `0` / `"0.00"` / `null` (for avg resolution hours when zero resolved tickets exist, rendered as `—`) rather than placeholder values. |
| CSV export parity | **PASS** | V2.1 fixed missing `"procurement"` section in the `"executive"` CSV export loop so executive CSV exports match displayed BI cards. Export enforces `bi.export` + per-section read permissions and formula-safe CSV escaping. |
| Deterministic financial calculations | **PASS** | Uses `Decimal` arithmetic (`money()` helper / `ROUND_HALF_UP`) with zero floating-point totals. |
| Frontend/Backend field-name parity | **PASS (Defect Fixed)** | Manual Chrome visual QA caught a real Prompt 10 UI mapping bug in `apps/web/src/app/app/bi/page.tsx`: it read `finance.total_expense`, `finance.outstanding_receivables`, `crm.pipeline_value`, and `crm.won_value` instead of the backend's actual `total_expenses`, `outstanding_balance`, `open_pipeline_value`, and `won_deals_value`, displaying `USD 0.00` for real non-zero balances. Fixed and locked down with a Vitest regression test. |

---

## 2. Regression Tests Added (PG16 & Vitest)

- `test_v2_1_payroll_procurement_helpdesk_bi_and_ai_guards`: Verifies executive CSV export includes `procurement` section rows, restricted roles cannot retrieve payroll metrics or export unauthorized sections, and cross-tenant `department_id` is rejected.
- `test_v2_1_bi_department_breakdown_concurrency_and_returns_cap`: Creates employees across two departments, records attendance and overlapping leave, and asserts department-filtered BI `attendance_breakdown` and `leave_breakdown` include only the target department's records.
- `apps/web/src/__tests__/v2-modules.test.tsx`: Verifies `BusinessIntelligencePage` renders `total_expenses` (`13,493.40`), `outstanding_balance` (`4,950.00`), `open_pipeline_value` (`12,500.00`), and `won_deals_value` (`8,200.00`) from the exact backend response shape.

All tests passed on PostgreSQL 16 + pgvector (`65/65` pytest suite green).
