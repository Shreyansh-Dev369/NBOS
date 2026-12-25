# NBOS Version 2.1 — Full Browser QA Report

**Date:** 2026-12-25  
**Browser:** Google Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`) driven by Playwright (`apps/web/e2e/prompt11-v2-1-qa.spec.ts`)  
**Target:** Rebuilt Next.js `16.5.1` (`http://127.0.0.1:3000`) -> FastAPI (`http://127.0.0.1:8000`) -> PostgreSQL 16 (`nbos_qa`)  
**Account:** `qa.owner@nbos-qa.example` (preserved; password in gitignored `.env.qa`, never printed)  
**Final Suite Result:** **`1 passed (2.8m)` (`PW_EXIT=0`)** — zero console errors, zero HTTP `>=400` responses, zero horizontal overflow (desktop `1440x900` and mobile `390x844`).

---

## 1. Rate-Limit-Safe Pacing Strategy

Production rate limiting (`rate_limit_api_per_minute = 120`) was **kept enabled** (not weakened or disabled). An earlier back-to-back Playwright run tripped HTTP `429 Too Many Requests` at `10:02:00 UTC` (visible as honest retry error banners on initial `v1-projects.png` and `v1-ai.png`). To verify all routes cleanly without altering production controls, `prompt11-v2-1-qa.spec.ts` paces requests across 3 sliding-window batches (`10s` startup wait + two `62s` resets).

Screenshots were captured to `D:\nbos_tmp\qa-screenshots\` (outside the git repository; redirected from `C:` after `C:` reached `0 MB` free on the penultimate write).

---

## 2. Visual Defects Caught & Fixed During Manual Inspection

| Defect Caught | Visual Evidence | Fix Applied | Re-Verification |
|---|---|---|---|
| **BI Finance/CRM field-name mismatch (Real Bug!)** | Initial `v2-bi.png` displayed `EXPENSES USD 0.00`, `RECEIVABLES USD 0.00`, and `Won Value USD 0.00` while Overview/Finance showed `13,493.40`, `4,950.00`, and `24,000.00`. | Fixed `apps/web/src/app/app/bi/page.tsx` to read `total_expenses`, `outstanding_balance`, `open_pipeline_value`, and `won_deals_value`, matching backend schemas. Added Vitest regression test. | Retaken `v2-bi.png` matches Overview & Finance to the penny (`USD 7,000.00`, `USD 13,493.40`, `USD 4,950.00`, `USD 24,000.00`). |
| **`AreaTrendChart` SVG x-axis edge clipping** | Initial `v1-overview.png` and `v1-finance.png` clipped `2026-11` -> `026-11` and `2026-12` -> `2026-1`. | Set `textAnchor` to `"start"` (first tick), `"end"` (last tick), and `"middle"` (interior ticks) in `apps/web/src/components/ui/trend-chart.tsx`. | Retaken `v1-overview-fixed.png` and `v1-finance-fixed.png` show crisp unclipped `2026-11` and `2026-12`. |
| **Payroll Review modal too narrow (`Net` hidden off-edge)** | Initial `v2-1-payroll-review.png` wrapped currency cells and clipped the `Net` column. | Added `size="xl"` (`max-w-4xl`) to `apps/web/src/components/ui/dialog.tsx` and applied `size="xl"` + `whitespace-nowrap` in `payroll/page.tsx`. | Retaken `v2-1-payroll-review.png` displays all 8 columns (`Employee`..`Net`) cleanly side-by-side. |
| **Helpdesk queue filter controls stacked vertically** | Initial `v2-helpdesk.png` stacked search `Input` and status `Select` vertically due to `CONTROL_BASE` `w-full`. | Wrapped controls in `w-44 shrink-0` and `w-40 shrink-0` inside `flex-nowrap` on `sm+` in `helpdesk/page.tsx`. | Retaken `v2-helpdesk.png` renders both filters cleanly inline. |

---

## 3. Hydrated Route-by-Route Verification Matrix

Every screenshot below was **manually opened and inspected after API hydration** (loading-state captures caught on early `v2-payroll.png`/`v2-bi.png` were re-waited on live data and retaken).

### Desktop (`1440x900`) — All 9 V2 Modules & V2.1 Interactive Dialogs

| Route / View | Screenshot | Hydrated Data Verified | Status |
|---|---|---|---|
| `/app/hrms` | `v2-hrms.png` | `EMP-QA-001` Aarav Narayana, `EMP-QA-002` Priya Sharma, KPIs (`2/2/1/1`), `Docs` buttons, search | **PASS** |
| `/app/hrms` (Docs modal) | `v2-1-hrms-docs.png` | `Employee Documents — EMP-QA-001`, upload form, `Mark confidential (requires hr.employees.sensitive.read)` | **PASS** |
| `/app/payroll` | `v2-payroll.png` | `PAY-7BBFCA`, `USD 11,300.00` gross, `USD 565.00` deductions, `USD 10,735.00` net, `finalized` / `Reconciled`, non-statutory banner | **PASS** |
| `/app/payroll` (Review `xl`) | `v2-1-payroll-review.png` | All 8 columns unclipped (`Employee`, `Base`, `Earnings`, `Adjustments`, `Gross`, `Deductions`, `Employer`, `Net`) | **PASS** |
| `/app/inventory` | `v2-inventory.png` | `NBOS-EDGE-100`, `78.000` on-hand, `3.000` reserved, `5.000` in-transit, `75.000` available, `USD 9,337.38` valuation | **PASS** |
| `/app/warehouse` | `v2-warehouse.png` | `WH-MAIN` Central Fulfillment Hub (Default), `WH-WEST` West Regional Depot | **PASS** |
| `/app/procurement` | `v2-procurement.png` | `VND-23470D` Apex Hardware Components Ltd, `1 (1 delayed)`, `USD 1,486.80`, `Docs` button, search | **PASS** |
| `/app/procurement` (RFQs tab) | `v2-1-procurement-rfq.png` | `+ New RFQ` CTA, honest empty states for RFQs and Supplier Quotations | **PASS** |
| `/app/supply-chain` | `v2-supply-chain.png` | `SHP-B1CD8F`, `PO-AC47D1`, `QA-TRK-001`, `internal_manual`, `delayed`, manual disclaimer | **PASS** |
| `/app/marketing` | `v2-marketing.png` | `CMP-Q4-V2` Enterprise Operations Launch, `USD 2,400.00 / USD 12,000.00`, honest channel disclaimer | **PASS** |
| `/app/helpdesk` | `v2-helpdesk.png` | `TKT-B80CEC` Invoice line-item export clarification, `SLA Overdue` badge, inline search + status filter | **PASS** |
| `/app/helpdesk` (Inspect modal) | `v2-1-helpdesk-ticket.png` | Attachments + `Internal only` upload, blue `Customer Visible` vs amber locked `Internal Note`, distinct `Public Reply` composer, `Preview Customer View`, `Resolve`, `Escalate` | **PASS** |
| `/app/bi` | `v2-bi.png` | `INCOME USD 7,000.00`, `EXPENSES USD 13,493.40`, `RECEIVABLES USD 4,950.00`, `Won Value USD 24,000.00`, all 8 module cards | **PASS** |

### Desktop (`1440x900`) — V1 Modules & Cross-Module Deal View

| Route / View | Screenshot | Hydrated Data Verified | Status |
|---|---|---|---|
| `/app` (Overview) | `v1-overview-fixed.png` | `2026-11`/`2026-12` unclipped, `15/15` Active modules, `Attention & Action Center`, honest `Unconfigured` AI state | **PASS** |
| `/app/crm` | `v1-crm.png` | Live pipeline, leads, conversion metrics (captured during V1 inspection pass) | **PASS** |
| `/app/crm/deals/[id]` | `v2-1-crm-deal.png` | `Meridian NBOS Enterprise Deployment` (`USD 24,000.00`, `Closed Won`, linked `PRJ-CB253E`), `Inventory Reservation` panel | **PASS** |
| `/app/erp` | `v1-erp.png` | Live canonical ERP catalog, customers, vendors (captured during V1 inspection pass) | **PASS** |
| `/app/finance` | `v1-finance-fixed.png` | `2026-11`/`2026-12` unclipped, `5950.00` invoiced, `1000.00` cash, `4950.00` AR, `7000.00` income, `13493.40` expenses | **PASS** |
| `/app/projects` | `v1-projects-hydrated.png` | `PRJ-E8D3DE` (0%), `PRJ-CB253E` (50%), delayed badges, filters, zero `429` errors | **PASS** |
| `/app/ai` | `v1-ai-hydrated.png` | Honest `LLM: Unconfigured`, `Embeddings: Unconfigured`, RAG controls, approval notice, zero `429` errors | **PASS** |
| `/app/roles` | `v1-roles.png` | 4 system roles, 14 Configurable V2 Role Templates, 75-permission custom role builder | **PASS** |

### Mobile (`390x844`)

| Route | Screenshot | Overflow | Observations |
|---|---|---|---|
| `/app/hrms` | `mobile-hrms.png` | None | Clean vertical stack, hamburger drawer button, tabs wrap cleanly. Minor cosmetic: header breadcrumb truncates tightly (`Overview > H`) beside 5 header icons. |
| `/app/payroll` | `mobile-payroll.png` | None | Non-statutory banner, KPI cards, and 7 tabs wrap cleanly. Same tight breadcrumb truncation. |
| `/app/procurement` | `mobile-procurement.png` | None | Supplier table scrolls safely inside `overflow-x-auto`. Same tight breadcrumb truncation. |
| `/app/helpdesk` | `mobile-helpdesk.png` | None | KPI cards and tabs stack cleanly. Same tight breadcrumb truncation. |
| `/app/bi` | `mobile-bi.png` | None | Filter inputs, `Data Source:` banner, and KPI cards (`INCOME USD 7,000.00`) stack cleanly. Same tight breadcrumb truncation. |
