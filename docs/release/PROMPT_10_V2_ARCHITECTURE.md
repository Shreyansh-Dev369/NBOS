# NBOS Version 2 — Architecture & Module Design

**Version:** 2.0  
**Architecture Style:** Modular Monolith (extending V1 FastAPI + SQLAlchemy Async + PostgreSQL 16/pgvector + Next.js App Router/TypeScript)  
**Baseline Commit:** `9045d78`

---

## 1. Module Registry & Dependency DAG (Acyclic)

All 9 V2 modules are registered in `apps/api/src/nbos/domain/modules.py` with `default_enabled=False` (preserving V1 org creation defaults) and explicit acyclic dependencies:

```mermaid
flowchart TD
    tasks["tasks (V1)"]
    erp["erp_core (V1)"]
    crm["crm (V1)"]
    fin["finance (V1)"]
    proj["projects (V1)"]
    ai["ai_assistant (V1)"]

    hrms["hrms (V2)"]
    payroll["payroll (V2)"]
    inv["inventory (V2)"]
    wh["warehouse (V2)"]
    proc["procurement (V2)"]
    sc["supply_chain (V2)"]
    mkt["marketing (V2)"]
    hd["helpdesk (V2)"]
    bi["bi (V2)"]

    tasks --> crm
    erp --> crm
    erp --> fin
    tasks --> proj
    erp --> hrms
    hrms --> payroll
    fin --> payroll
    erp --> inv
    inv --> wh
    erp --> proc
    inv --> proc
    fin --> proc
    inv --> sc
    proc --> sc
    crm --> mkt
    crm --> hd
```

- `bi` has `depends_on=()` and dynamically queries only the modules enabled in the tenant **and** permitted for the calling user.
- Zero circular module dependencies exist.

---

## 2. Shared Entity Model & Database Migration Plan

| Revision | Scope | Key Extensions / New Tables |
|---|---|---|
| `0014_v2_hrms` | HRMS | Extends `erp_departments` (`parent_department_id`, `description`, `cost_center`). Adds `hr_teams`, `hr_designations`, `hr_employees`, `hr_employment_history`, `hr_employee_documents`, `hr_attendance_records`, `hr_attendance_corrections`, `hr_leave_types`, `hr_leave_policies`, `hr_leave_balances`, `hr_leave_requests`, `hr_job_openings`, `hr_candidates`, `hr_job_applications`, `hr_interviews`. |
| `0015_v2_payroll` | Payroll | Adds `payroll_rule_sets`, `payroll_salary_components`, `payroll_salary_structures`, `payroll_salary_structure_items`, `payroll_employee_compensations`, `payroll_periods`, `payroll_runs`, `payroll_run_items`, `payroll_adjustments`, `payroll_payslips`. |
| `0016_v2_inventory_warehouse` | Inventory & Warehouse | Extends `erp_products` and `erp_inventory_movements`. Adds `warehouses`, `warehouse_zones`, `warehouse_locations`, `warehouse_stock_levels`, `inventory_reservations`, `inventory_reconciliations`, `inventory_reconciliation_items`, `warehouse_transfers`, `warehouse_transfer_items`. |
| `0017_v2_procurement_supply_chain` | Procurement & Supply Chain | Extends `erp_vendors`. Adds `supplier_documents`, `purchase_requests`, `purchase_request_items`, `rfqs`, `rfq_items`, `supplier_quotations`, `supplier_quotation_items`, `purchase_orders`, `purchase_order_items`, `goods_receipts`, `goods_receipt_items`, `supplier_invoices`, `purchase_returns`, `purchase_return_items`, `supply_chain_shipments`, `supply_chain_exceptions`. |
| `0018_v2_marketing_helpdesk` | Marketing & Helpdesk | Extends `crm_leads` (`source_campaign_id`). Adds `marketing_campaigns`, `marketing_segments`, `marketing_campaign_activities`, `marketing_campaign_expenses`, `marketing_lead_attributions`, `helpdesk_sla_policies`, `helpdesk_escalation_rules`, `helpdesk_tickets`, `helpdesk_ticket_comments`, `helpdesk_ticket_attachments`, `helpdesk_ticket_history`. |

All migrations preserve existing V1 rows, use nullable or defaulted columns, include `organization_id` indexes, foreign keys with deliberate `ON DELETE` semantics, unique constraints, and clean `downgrade()` paths verified on `nbos_test`.

---

## 3. Security, Privacy & Integrity Architecture

1. **Tenant Isolation:** Every V2 ORM table contains a non-null indexed `organization_id` FK (`organizations.id`). All lookups enforce `organization_id == tenant.organization_id`. Cross-tenant foreign keys are verified explicitly before inserts/updates.
2. **Granular RBAC + 14 Role Templates:** New module-specific permissions (`hr.*`, `payroll.*`, `inventory.*`, `warehouse.*`, `procurement.*`, `supply_chain.*`, `marketing.*`, `helpdesk.*`, `bi.*`) protect every FastAPI route and service boundary. `SYSTEM_ROLE_DEFINITIONS` retains least privilege (`manager` and `employee` NEVER receive `payroll.read`/`payroll.write`/`payroll.approve` or `hr.employees.sensitive.read`). Fourteen configurable templates (`hr_admin`, `hr_manager`, `recruiter`, `employee_self_service`, `payroll_admin`, `finance_manager`, `inventory_manager`, `warehouse_operator`, `procurement_manager`, `procurement_approver`, `marketing_manager`, `support_agent`, `support_manager`, `business_analyst`) instantiate normal editable org roles.
3. **Payroll Jurisdiction Separation & Decimal Discipline:** Core calculation engine (`services/payroll_rules.py`) uses `Decimal` (`ROUND_HALF_UP`, zero `float`). Only explicitly configured `GENERIC` (non-statutory) rule sets ship out of the box (`statutory_compliance_claimed = False`). No statutory tax brackets or legal compliance claims are fabricated.
4. **Anti-Leakage Controls:**
   - Sensitive HR fields (`personal_email`, `personal_phone`, `date_of_birth`, `home_address`, `national_id`, `emergency_contact_*`, `bank_account_last4`, `base_salary`) are omitted unless caller holds `hr.employees.sensitive.read` or is accessing their own authorized self-service record where appropriate.
   - Global search excludes payroll, compensation, personal PII, candidate private data, and internal helpdesk notes.
   - Audit log `_SENSITIVE_META_KEYS` redacts payroll, compensation, banking, tax/national ID, and personal PII fields recursively.
   - Helpdesk customer-visible endpoints strictly filter `is_internal = False`.
   - Secure local document/attachment storage (`services/file_storage.py`) enforces allowlisted extensions/MIME, 5 MB limit, SHA-256 checksum, random UUID disk names, path-traversal guards, and authenticated RBAC-gated streaming downloads (`Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`).
5. **Transaction Safety & Concurrency:** Stock mutations lock `erp_products` and `warehouse_stock_levels` via `.with_for_update()` (with Postgres row locking), enforce `idempotency_key` uniqueness, prevent negative stock unless `allow_negative_stock` is explicitly enabled and authorized, and record `balance_after` on every `ERPInventoryMovement`. Warehouse transfer stock moves through `available -> in_transit` on dispatch so stock is never double-counted across two warehouses.
6. **Honest External Boundaries:** No GPS/biometric attendance, external job boards, barcode scanning hardware, live carrier tracking, email/SMS/WhatsApp/ad delivery, or live unconfigured AI inference is simulated or misrepresented as live.
