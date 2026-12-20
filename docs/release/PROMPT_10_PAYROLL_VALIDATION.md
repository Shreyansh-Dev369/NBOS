# NBOS V2 — Payroll Validation Report

**Module Code:** `payroll`  
**Dependencies:** `hrms`, `finance`  
**Migration:** `0015_v2_payroll`  
**Status:** Implemented & verified on PostgreSQL 16 + `pgvector`

## 1. Jurisdiction & Statutory Compliance Position
- Core calculation engine (`apps/api/src/nbos/services/payroll_rules.py`) is strictly decoupled from jurisdiction rules (`payroll_rule_sets`).
- Ships exclusively with `GENERIC` (non-statutory, org-configured) rule sets (`statutory_compliance_claimed = False` hard-enforced in service layer).
- **No statutory tax rates, withholding brackets, social security contributions, or labour-law compliance claims are fabricated.**
- Every API summary, run record, payslip snapshot, and `/app/payroll` UI view displays the explicit non-statutory disclaimer banner.

## 2. Arithmetic & Workflow Controls
- Deterministic `Decimal` arithmetic (`ROUND_HALF_UP`, scale `0.01`, zero `float`).
- Verified against classic IEEE-754 drift case (`0.10 + 0.20 = 0.30`, `5%` of `100.30 = 5.02`, net `95.27`).
- Strict state machine: `draft` -> `pending_approval` -> `approved` -> `finalized` (direct `draft -> finalized` blocked with HTTP `409`).
- Idempotent run creation via unique `(organization_id, idempotency_key)`.
- Finalization generates immutable `payroll_payslips` snapshots and optionally posts balanced expense reconciliation to `FinanceTransaction` (`Payroll & Contractors` category).

## 3. Anti-Leakage Controls Verified
- `payroll.read` / `payroll.write` / `payroll.approve` withheld from default `manager` and `employee` roles.
- `payroll.payslips.self_read` restricts employees strictly to their own finalized payslips (probing a colleague's `employee_id` returns HTTP `403`).
- `AuditEvent` metadata omits `base_salary`, `gross_pay`, `net_pay`, and bank digits (`_SENSITIVE_META_KEYS` recursively redacts payroll/banking keys).
- Global search excludes all payroll models completely.
- `INTERNAL_TOOL_REGISTRY` contains **zero** payroll read or execution tools; autonomous payroll execution is impossible via AI.
- BI endpoint returns `payroll: null` when caller lacks `payroll.read` or module access.
