# NBOS Version 2 — QA Login & Synthetic Test Data Guide

**Environment:** Local workstation PostgreSQL `16.16` + `pgvector 1.0.0` (`nbos_qa` database)  
**Bootstrap Script:** [bootstrap_qa_v2.py](../../scripts/bootstrap_qa_v2.py) (idempotent — verified by running twice with exit code `0` and zero duplicates)

---

## 1. Preserved Single QA Login Account

- **Login ID (Email):** `qa.owner@nbos-qa.example`
- **Password:** Stored exclusively in gitignored `D:\NBOS\.env.qa` (`NBOS_QA_PASSWORD`, verified via `git check-ignore -v .env.qa` -> `.gitignore:26:.env.*`). **Never echoed, logged, or committed.**
- **Account Status:** Active (`is_active = true`), role `owner` (preserved from Prompt 09 without password rotation or DB reset).
- **Workspace Name / Slug:** `NBOS QA Workspace` (`nbos-qa-workspace`)
- **Preserved Existing Accounts/Tenants:** `Isolated Private Corp` (`isolated-private-corp`) and local account `dev.shreyansh369@gmal.cpm` remain untouched.
- **Assigned Owner Permissions:** `75` canonical permissions (all V1 + V2 permissions, verified live on `nbos_qa`).
- **Enabled Modules (`15` total):** `ai_assistant`, `bi`, `crm`, `erp_core`, `finance`, `helpdesk`, `hrms`, `inventory`, `marketing`, `payroll`, `procurement`, `projects`, `supply_chain`, `tasks`, `warehouse`.
- **Application Login URL:** `http://127.0.0.1:3000/login`
- **API Health URL:** `http://127.0.0.1:8000/api/v1/health`

---

## 2. Synthetic V2 QA Records Seeded (Additive to V1 QA Data)

| Module | Representative Synthetic Records |
|---|---|
| **HRMS** | Departments `OPS` (Enterprise Operations) & `ENG` (Engineering); team `PLAT` (Platform Core); designation `SE-SR` (Senior Engineer); employees `EMP-QA-001` (`Aarav Narayana`, linked to QA owner) & `EMP-QA-002` (`Priya Sharma`); attendance check-in/out (`7.50h` / `8.00h` net); `ANNUAL` leave type, balance (`18.00` days), pending request; job `JOB-QA-01` (`Supply Chain Coordinator`), candidate `Rohan Patel`, application. |
| **Payroll** | Non-statutory `GENERIC` rule set `v1.0.0` (`5.00%` illustrative Org Savings Deduction, `statutory_compliance_claimed = false`); component `ALLOW` (`$250.00`); structure `STD-MONTHLY`; compensations for 2 employees (`$6,000.00` & `$4,800.00`); period `2026-11`; approved & finalized run `qa-v2-nov-2026` posted to Finance. |
| **Inventory & Warehouse** | Warehouses `WH-MAIN` (`Central Fulfillment Hub`, Bengaluru, zone `Z-PICK`, location `A-01-B1`) & `WH-WEST` (`West Regional Depot`, Mumbai); product `QA-SENSOR-100` (`Industrial IoT Node`, min `10`, reorder `15`, reorder qty `25`, opening stock `40`); reservation (`3.000`); dispatched in-transit transfer (`5.000`, `WH-MAIN -> WH-WEST`). |
| **Procurement & Supply Chain** | Vendor `VND-QA-1` (`Precision Supplies Ltd`); purchase request (`Q1 Replenishment Requisition`); overdue approved PO (`12` units @ `$118.00` + `5%` tax); partial GRN (`6` units received); reconciled supplier invoice `VND-INV-QA-01` (`$743.40`); manual shipment `QA-TRK-001` (`delayed`, `tracking_source="internal_manual"`); open high-severity exception (`Supplier partial delivery overdue`). |
| **Marketing** | Campaign `CMP-Q4-V2` (`Enterprise Operations Launch`, `$12,000.00` budget, `active`); segment `Mid-Market Operations Leaders`; expense (`$2,400.00`); CRM lead attribution linked when a V1 CRM lead exists. |
| **Helpdesk** | SLA policy `High Priority Standard SLA` (`60m` response / `480m` resolution); ticket `Invoice line-item export clarification` (`billing`, `high`, linked to existing V1 `ERPCustomer`); 1 public customer-visible response + 1 isolated internal note (`is_internal=true`). |

---

## 3. Exact Local Startup Commands (Windows PowerShell 5.1)

Run each service in its own PowerShell terminal:

```powershell
# 1. Start PostgreSQL 16 + pgvector (if not already running)
& "D:\pg16_nbos\pgsql\bin\postgres.exe" -D "D:\pg16_nbos\data"

# 2. (Optional, idempotent) Ensure schema is at head and V2 QA data is seeded
Set-Location D:\NBOS\apps\api
$env:DATABASE_URL = "postgresql+asyncpg://nbos:nbos_ci_password@127.0.0.1:5432/nbos_qa"
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe D:\NBOS\scripts\bootstrap_qa_v2.py

# 3. Start FastAPI Backend (port 8000)
Set-Location D:\NBOS\apps\api
$env:ENVIRONMENT = "development"
$env:DATABASE_URL = "postgresql+asyncpg://nbos:nbos_ci_password@127.0.0.1:5432/nbos_qa"
$env:JWT_SECRET_KEY = (& .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_hex(32))")
$env:CORS_ORIGINS = '["http://127.0.0.1:3000","http://localhost:3000"]'
$env:LLM_PROVIDER = "none"
$env:EMBEDDING_PROVIDER = "none"
.\.venv\Scripts\uvicorn.exe nbos.main:app --host 127.0.0.1 --port 8000

# 4. Build & Start Next.js Frontend (port 3000)
Set-Location D:\NBOS\apps\web
$env:NEXT_PUBLIC_API_BASE_URL = "http://127.0.0.1:8000"
$env:TEMP = "D:\nbos_tmp"; $env:TMP = "D:\nbos_tmp"
node .\node_modules\next\dist\bin\next build
node .\node_modules\next\dist\bin\next start -H 127.0.0.1 -p 3000
```

> **Note:** `next.config.ts` sets `output: "standalone"`, so Next.js prints a warning on `next start`; static/client routes work cleanly in local QA, or use `node .next/standalone/server.js` (with `HOSTNAME=127.0.0.1 PORT=3000`) for standalone container parity.

---

## 4. Browser Login Verification

Verified live with Playwright (`apps/web/e2e/prompt10-v2-modules.spec.ts`) using Google Chrome against `http://127.0.0.1:3000/login` + FastAPI on `http://127.0.0.1:8000` + PostgreSQL 16 `nbos_qa`: **1 passed in 13.2s** with zero console errors and zero HTTP `>= 400` responses across all 9 V2 routes and `/app/roles`.
