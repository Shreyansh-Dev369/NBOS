# NBOS Version 2.1 — Final Acceptance Report (Prompt 11)

**Evaluation Date:** 2026-12-25  
**Repository:** `D:\NBOS`  
**Branch:** `main` (unpushed ahead of `origin/main`; no push performed)  
**Verified Baseline Commit:** `9d30297` (`feat(v2): expand NBOS with enterprise operations modules (Prompt 10)`)  
**Release Verdict:** **CONDITIONAL GO** (local/evaluation V2.1 product accepted; **cloud production deployment remains blocked** pending external release gates `BLK-01`..`BLK-04`)

---

## 1. Acceptance Scorecard

| Gate | Status | Summary Evidence |
|---|---|---|
| Baseline verified (`9d30297`) & scope held | **PASS** | Exact commit match; zero V3 scope added; V1 modules preserved. |
| Missing V2 UI workflows closed | **PASS** | HRMS docs + attendance corrections, Payroll components/adjustments/review (`xl`)/approval/payslip breakdown, Procurement RFQs/quotes/comparison/selection/returns/supplier docs, Helpdesk attachments/SLA/escalations/distinct internal vs customer replies — all wired to live FastAPI APIs. |
| CRM-to-inventory automation | **PASS** | Migration `0019_v2_1_crm_deal_inventory`, explicit opt-in `auto_reserve_on_win`, row locking, idempotency key `crm-deal-res:{deal_id}:{cycle+1}`, rollback on insufficient stock, auto-release on Lost/reopen, drift guard `409`, `crm.write`+`inventory.write` RBAC, PG16 concurrency test `[200, 409]`. |
| All 9 V2 modules + V1 functional | **PASS** | `233` OpenAPI paths / `336` ops; `53/53` Next.js static pages; every V1 and V2 route hydrated cleanly in Google Chrome. |
| BI accuracy & regression tests | **PASS** | Executive CSV includes `procurement`; dept-scoped attendance/leave join filters + date overlap fixed; real Prompt 10 UI field-mapping bug (`total_expenses`, `outstanding_balance`, `open_pipeline_value`, `won_deals_value`) caught via screenshot inspection, fixed, and Vitest-locked. |
| AI & workflow safety audit | **PASS** | Zero payroll tools; all 6 V2 tools `read_only`; SQL-level RAG perm filtering; SHA-256 approval binding; Helpdesk internal notes excluded; honest `UnconfiguredLLMProvider` (`BLK-01`). |
| Security & tenant isolation retest | **PASS (`0` Critical/High)** | Tightened CRM stock endpoints to `crm.write`; added cross-tenant FK ownership checks; hardened RFQ/PO/return guards; excluded inactive payroll components; aligned HRMS UI RBAC; production `120 req/min` rate limiter verified intact. |
| Full browser QA (desktop + mobile) | **PASS** | `prompt11-v2-1-qa.spec.ts` `1/1` (`PW_EXIT=0`, `2.8m`); all 24+ hydrated desktop & mobile screenshots manually inspected; `AreaTrendChart` clipping, Payroll `xl` modal, Helpdesk filter alignment, and BI field mapping fixed and visually re-verified. |
| Automated tests (Backend + Frontend) | **PASS** | `ruff` `0`, `mypy` `0` (`125` files), clean Alembic cycle (`0`), PG16 `pytest` **`65/65`**, `tsc` `0`, ESLint modified files `0`, Vitest **`15/15` (`55/55`)**, Next.js build **`53/53`** (`NEXT_BUILD_CPUS=2`). |
| Preserved QA account (`nbos_qa`) | **PASS** | `qa.owner@nbos-qa.example` intact at schema `0019`, password kept in gitignored `.env.qa` (never printed or committed). |
| External cloud gates (`BLK-01`..`BLK-04`) | **OPEN / BLOCKED** | Live AI provider keys, remote GitHub Actions CI, hosted cloud staging, managed cloud PG16 PITR drill remain open. |

---

## 2. Why `CONDITIONAL GO` (Not `GO`)

Every local engineering, security, BI, UI workflow, cross-module automation, and browser QA requirement for V2.1 is verified and passes with zero unresolved critical or high-severity defects. However, unattended cloud production release cannot be marked `GO` until external blockers `BLK-01`..`BLK-04` are closed:

1. **BLK-01:** Supply valid live `LLM_API_KEY` / `EMBEDDING_API_KEY` and re-verify live AI chat, RAG indexing, and agent flows.
2. **BLK-02:** Verify remote repository + credentials, push commits on `main`, and confirm green GitHub Actions CI run.
3. **BLK-03:** Provision hosted cloud staging with PostgreSQL 16 + `pgvector` and execute smoke/E2E tests against the staging URL.
4. **BLK-04:** Execute managed cloud PostgreSQL automated backup and PITR drill.

---

## 3. Verified Local QA Login & Startup Instructions

- **Login URL:** `http://127.0.0.1:3000/login`
- **API Health URL:** `http://127.0.0.1:8000/api/v1/health`
- **QA Email:** `qa.owner@nbos-qa.example`
- **QA Password:** Stored locally in gitignored `D:\NBOS\.env.qa` (`NBOS_QA_PASSWORD`) — **do not commit or print**.

### Startup Commands (Windows PowerShell 5.1)

```powershell
# 1. PostgreSQL 16 + pgvector
& "D:\pg16_nbos\pgsql\bin\postgres.exe" -D "D:\pg16_nbos\data"

# 2. FastAPI backend (port 8000, nbos_qa)
Set-Location D:\NBOS\apps\api
$env:ENVIRONMENT = "development"
$env:DATABASE_URL = "postgresql+asyncpg://nbos:nbos_ci_password@127.0.0.1:5432/nbos_qa"
$env:JWT_SECRET_KEY = (& .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_hex(32))")
$env:CORS_ORIGINS = '["http://127.0.0.1:3000","http://localhost:3000"]'
$env:LLM_PROVIDER = "none"
$env:EMBEDDING_PROVIDER = "none"
.\.venv\Scripts\uvicorn.exe nbos.main:app --host 127.0.0.1 --port 8000

# 3. Next.js frontend (port 3000; build first with $env:NEXT_BUILD_CPUS="2" on 8 GB RAM hosts)
Set-Location D:\NBOS\apps\web
$env:NEXT_PUBLIC_API_BASE_URL = "http://127.0.0.1:8000"
$env:TEMP = "D:\nbos_tmp"; $env:TMP = "D:\nbos_tmp"
node .\node_modules\next\dist\bin\next start -H 127.0.0.1 -p 3000
```

---

## 4. Complete Prompt 11 Documentation Index (`10 / 10`)

1. [PROMPT_11_V2_COMPLETION_AUDIT.md](./PROMPT_11_V2_COMPLETION_AUDIT.md)
2. [PROMPT_11_UI_WORKFLOW_VALIDATION.md](./PROMPT_11_UI_WORKFLOW_VALIDATION.md)
3. [PROMPT_11_CRM_INVENTORY_AUTOMATION.md](./PROMPT_11_CRM_INVENTORY_AUTOMATION.md)
4. [PROMPT_11_BI_VALIDATION.md](./PROMPT_11_BI_VALIDATION.md)
5. [PROMPT_11_AI_AND_WORKFLOW_AUDIT.md](./PROMPT_11_AI_AND_WORKFLOW_AUDIT.md)
6. [PROMPT_11_SECURITY_RETEST.md](./PROMPT_11_SECURITY_RETEST.md)
7. [PROMPT_11_BROWSER_QA.md](./PROMPT_11_BROWSER_QA.md)
8. [PROMPT_11_TEST_EVIDENCE.md](./PROMPT_11_TEST_EVIDENCE.md)
9. [PROMPT_11_KNOWN_LIMITATIONS.md](./PROMPT_11_KNOWN_LIMITATIONS.md)
10. [PROMPT_11_FINAL_ACCEPTANCE_REPORT.md](./PROMPT_11_FINAL_ACCEPTANCE_REPORT.md)
