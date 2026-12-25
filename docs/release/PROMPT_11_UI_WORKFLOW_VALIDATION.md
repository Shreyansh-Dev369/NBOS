# NBOS Version 2.1 — UI Workflow Validation

**Date:** 2026-12-25  
**Design System:** Preserved (Architectural Paper + Obsidian Sidebar, existing `AppShell`, `PagePanel`, `SectionTabs`, `Dialog`, `Badge`, `MetricStrip`).  
**Mock Data Policy:** Zero decorative forms or local-only mock submissions. Every implemented workflow calls live FastAPI endpoints backed by PostgreSQL 16.

---

## 1. Completed HRMS Workflows (`/app/hrms`)

| Workflow | Real Backend Endpoint(s) | Validation, Errors & RBAC |
|---|---|---|
| Employee document listing | `GET /api/v1/organizations/{org_id}/hrms/employees/{employee_id}/documents` | `Docs` button gated strictly on `hr.documents.read` (regression-tested in `v2-modules.test.tsx`). |
| Employee document upload | `POST /api/v1/organizations/{org_id}/hrms/employees/{employee_id}/documents` | Form gated on `hr.documents.write` (fixed from `hr.employees.write`). Confidential toggle gated on `hr.employees.sensitive.read` and defaults to `false` when unauthorized. File input resets via `docInputKey` after successful upload. |
| Employee document download | `GET /api/v1/organizations/{org_id}/hrms/documents/{document_id}/download` | Authenticated blob download with tenant + confidential-permission enforcement in backend. |
| Attendance correction request & approval | `GET/POST /api/v1/organizations/{org_id}/hrms/attendance/corrections`, `POST .../attendance/corrections/{id}/decide` | List loads when caller holds `hr.attendance.read` or `hr.attendance.write` (supports self-service visibility). Approval actions restricted to approvers; backend audits decisions. |
| Directory search | Client filter over live directory response | Filters by employee code, name, and department. |

---

## 2. Completed Payroll Workflows (`/app/payroll`)

**Statutory Disclaimer Preserved:** UI displays explicit `Non-Statutory Generic Rule Engine` and `Non-Statutory Generic Rules` warnings. No jurisdiction-specific statutory tax filing or labour-law compliance is claimed.

| Workflow | Real Backend Endpoint(s) | Validation, Errors & RBAC |
|---|---|---|
| Salary component create & edit | `POST /api/v1/organizations/{org_id}/payroll/components`, `PATCH .../components/{component_id}` | Supports `earning`, `deduction`, `employer_contribution`, `fixed` or `percent_of_base`, and `is_active` toggle. Deactivated components are excluded from new payroll runs. |
| Compensation adjustment creation | `POST /api/v1/organizations/{org_id}/payroll/adjustments` | Dropdowns filtered to open payroll periods (`status === "open"`) and active employee compensations (`is_active === true`). |
| Payroll calculation review | `GET /api/v1/organizations/{org_id}/payroll/runs/{run_id}` | Opens in widened `Dialog` (`size="xl"`, `max-w-4xl`) displaying all 8 columns without clipping: `Employee`, `Base`, `Earnings`, `Adjustments`, `Gross`, `Deductions`, `Employer`, and `Net`, plus employer contribution subtotal when > 0. |
| Approval, rejection & finalization | `POST .../runs/{run_id}/submit`, `.../decide`, `.../finalize` | `runAction` returns `Promise<boolean>` and the Review modal stays open on API failure so validation errors remain visible. Reject requires a non-empty reason; rejected runs display `rejection_reason`. |
| Payslip access & breakdown modal | `GET /api/v1/organizations/{org_id}/payroll/payslips` | Non-admin callers see `My Payslips` (`payroll.payslips.self_read`). `View` modal renders Gross, Deductions, Net Pay, line-item earnings/deductions, and non-statutory disclaimer from `snapshot_json`. |

---

## 3. Completed Procurement Workflows (`/app/procurement`)

| Workflow | Real Backend Endpoint(s) | Validation, Errors & RBAC |
|---|---|---|
| Supplier search | Client filter over `GET .../procurement/suppliers` | Filters live ERP vendors by code or name. |
| Supplier document upload & download | `GET/POST .../suppliers/{vendor_id}/documents`, `GET .../supplier-documents/{document_id}/download` | Loading state (`docLoading`), file input reset (`docInputKey`), authenticated download, tenant-isolated backend storage. |
| RFQ creation | `GET/POST .../procurement/rfqs` | Backend verifies `product_id` belongs to caller's organization. |
| Supplier quotation entry | `GET/POST .../procurement/quotations` | Quote modal filters strictly to `"open"` RFQs; backend rejects quotations on non-open RFQs (`409`). |
| Quotation comparison & supplier selection | `POST .../quotations/{quotation_id}/select` | Displays RFQ number per quote and computes lowest bid per `rfq_id` (not globally across unrelated RFQs). Backend blocks selecting on closed/cancelled/already-awarded RFQs (`409`). |
| Purchase return creation | `GET/POST .../procurement/returns` | `New Return` button gated on existence of received PO (`partially_received`/`received`/`closed`); modal filters to POs with `received_qty > 0`. Backend caps cumulative returned qty <= received qty (`409`). |

---

## 4. Completed Helpdesk Workflows (`/app/helpdesk`)

| Workflow | Real Backend Endpoint(s) | Validation, Errors & RBAC |
|---|---|---|
| Ticket search, status filter & SLA visibility | `GET .../helpdesk/tickets` | Search input (`w-44`) and status select (`w-40`) sit cleanly side-by-side in the queue header. Overdue tickets display an `SLA Overdue` badge using pure `nowTs` state (updated on Refresh; React 19 `react-hooks/purity` compliant). |
| Ticket inspect & error handling | `GET .../tickets/{ticket_id}` / `.../customer-view` | `loadTicket` wrapped in `try/catch` to surface honest error banners; resets `isInternal` and `attInternal` flags when entering customer view. |
| Internal notes vs customer-visible replies | `POST .../tickets/{ticket_id}/comments` | Visually distinct composer styling (border, background tint, badge, and submit button text) separates `Customer-Visible Reply` from `Internal Investigation Note`. Internal notes are excluded from `customer-view` and AI context. |
| Secure attachment upload & download | `POST .../tickets/{ticket_id}/attachments`, `GET .../attachments/{attachment_id}/download` | File input resets via `attInputKey`. Internal vs customer-visible flag respected by backend access controls. |
| SLA policies & escalation management | `GET/POST .../sla-policies`, `GET/POST .../escalation-rules` | `Add SLA` modal gated on `helpdesk.manage`; escalation rules displayed and manageable under `SLA & Escalations` tab. |

---

## 5. Cross-Module Integration & Shared Polish

- **CRM Deal Detail (`/app/crm/deals/[dealId]`):** Added `Inventory Reservation` panel displaying linked SKU, warehouse, quantity, `auto_reserve_on_win` flag, active/released reservation status, and manual Reserve/Release buttons gated on `crm.write` + `inventory.write` and enabled `inventory`/`warehouse` modules.
- **UI Defect Fixes:**
  - `apps/web/src/components/ui/dialog.tsx`: Added `size="xl"` (`max-w-4xl`).
  - `apps/web/src/components/ui/trend-chart.tsx`: Set SVG x-axis label `textAnchor` to `"start"` (first tick), `"end"` (last tick), and `"middle"` (interior ticks) to eliminate `026-11` / `2026-1` edge clipping.
- **Secondary Items Left API-Only (Non-Blocking):** Creating HR leave types/policies, Payroll salary structure builder, Warehouse transfer creation modal, Procurement PR creation modal, and Marketing expense/segment forms remain API-only and are disclosed in `PROMPT_11_KNOWN_LIMITATIONS.md`.
