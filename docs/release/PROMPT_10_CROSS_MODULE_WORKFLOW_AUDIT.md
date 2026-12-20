# NBOS Version 2 — Cross-Module Workflow Audit

**Audit Date:** 2026-12-20  
**Status:** Workflows A–C and E–H implemented and verified end-to-end; Workflow D partially wired (explicit manual/API reservation rather than auto-deduction on CRM deal close).

---

| Workflow | Connected Flow | Canonical Entities Reused | Verification Evidence |
|---|---|---|---|
| **A — Employee Lifecycle** | Employee creation -> Department (`ERPDepartment`) -> Manager hierarchy -> Attendance check-in/out -> Leave request & approval -> Payroll eligibility -> BI employee metrics | `ERPDepartment`, `HREmployee`, `User`, `PayrollEmployeeCompensation` | PG16 `test_v2_end_to_end_workflows_rbac_and_tenant_isolation` + QA workspace seed (`EMP-QA-001`, `EMP-QA-002`). |
| **B — Procurement to Inventory & Finance** | Purchase Request -> Approval -> Purchase Order -> Approval -> Goods Receipt (GRN) -> Stock movement (`purchase_receipt`) -> Supplier Invoice -> Finance Reconciliation (`FinanceTransaction`) | `ERPVendor`, `ERPProduct`, `ERPInventoryMovement`, `Warehouse`, `FinanceCategory`, `FinanceTransaction` | PG16 test: Supplier `SUP-1` -> PO -> Approve -> GRN (`+20` units @ `45.00`) -> `SINV-100` (`$900.00`) -> reconciled (`status="reconciled"`, PO closed). |
| **C — Warehouse Operations** | Stock availability -> Transfer Request -> Approval -> Dispatch (`available -> in_transit`, zero double counting) -> Receipt confirmation (with discrepancy tracking) -> Complete | `Warehouse`, `WarehouseZone`, `WarehouseLocation`, `WarehouseStockLevel`, `ERPInventoryMovement` | PG16 test: `WH-A` `20 -> 12 on_hand`, `WH-B` `0 on_hand / 8 in_transit`, invalid skip `409`, receive `8` -> `completed`. |
| **D — Sales & Inventory** | CRM opportunity / ERP sale -> Stock reservation (`inventory_reservations` with `reference_type="sale_order"`) / deduction (`sales_deduction`) -> Finance invoice & payment | `ERPProduct`, `InventoryReservation`, `ERPInventoryMovement`, `FinanceInvoice`, `FinancePayment` | **Honest Boundary:** Reservation and `sales_deduction` movement APIs and concurrent oversell protection (`[201, 409]`) are live and tested; automatic stock reservation triggered directly from V1 CRM Deal stage transitions is **not** wired yet (documented in `PROMPT_10_KNOWN_LIMITATIONS.md`). |
| **E — Recruitment to Employee** | Job opening -> Candidate profile -> Application -> Interview scheduling -> Atomic Hire & Convert (`POST /recruitment/applications/{id}/hire`) -> Employee profile | `HRJobOpening`, `HRCandidate`, `HRJobApplication`, `HRInterview`, `HREmployee` | PG16 test: `Backend Engineer` -> `Maya Singh` -> interview -> hire -> `HREmployee` created with PII protection intact. |
| **F — Marketing to CRM** | Campaign -> Audience Segment -> Budget & Expenses -> Lead Attribution (`marketing_lead_attributions` + `CRMLead.source_campaign_id`) -> Workflow event (`marketing.lead.attributed`) | `CRMLead`, `CRMDeal`, `MarketingCampaign`, `MarketingSegment` | PG16 test: `Q4 Launch` -> lead `Lead One` attributed -> `campaigns[0].attributed_leads == 1`. |
| **G — Customer Support & Helpdesk** | Customer -> Support Ticket -> SLA policy targets -> Assignment -> Internal note (isolated) + Customer-visible reply -> Escalation/Resolve/Reopen -> CRM Activity (`CRMInteraction`) | `ERPCustomer`, `CRMCompany`, `CRMContact`, `CRMInteraction`, `HelpdeskTicket` | PG16 test: `API latency question` -> public + internal note -> internal note stripped from `customer-view`, non-privileged ticket reads, and search (`total == 0`). |
| **H — Executive Reporting (BI)** | Live aggregation across CRM, Finance, ERP, Projects, Tasks, HRMS, Payroll (restricted), Inventory, Supply Chain, Marketing, Helpdesk -> Permission-aware BI overview & formula-safe CSV export | Reuses existing module summary services directly (zero duplicate math) | PG16 test: owner sees full live metrics + CSV export `200`; worker lacking `bi.read` gets `403`; Payroll section returns `null` when unauthorized. |

---

## Dependency Hygiene

- All `15` modules form an acyclic DAG (`domain/modules.py`).
- V2 module enablement defaults to `False` for new organizations, preserving V1 onboarding behavior.
- Module disablement checks active dependents (verified: disabling `hrms` while `payroll` is enabled returns HTTP `409`; enabling `warehouse` without `inventory` returns HTTP `409`).
