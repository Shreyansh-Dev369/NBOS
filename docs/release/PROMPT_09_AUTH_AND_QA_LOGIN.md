# NBOS Version 1 — Prompt 09 Authentication & Dedicated QA Login Architecture

**Verification Date:** 2026-12-20  
**Environment:** Local QA Stack (`nbos_qa` PostgreSQL 16 + `pgvector`) — **LOCAL QA ONLY**

---

## 1. Dedicated QA Bootstrap Design

To ensure a permanent, manually inspectable V1 environment separate from `nbos_test` (whose pytest fixtures run `drop_all`), NBOS provides an idempotent bootstrap utility:

- **Script:** `scripts/bootstrap_qa.py`
- **Secret Handling:**
  - Never hardcodes any password in source code or documentation.
  - Reads `NBOS_QA_EMAIL` and `NBOS_QA_PASSWORD` from environment variables or a gitignored `--env-file` (default `.env.qa`), generating a 20-character strong random password via `secrets.choice` when absent and writing `.env.qa`.
  - Verified `.gitignore` contains `.env.*` (`!.env.example`) and confirmed `git check-ignore -v .env.qa` resolves cleanly.
  - Validates email compatibility with `LoginRequest` (`EmailStr`) after Prompt 09 browser QA uncovered that `.local` domains fail `email-validator` with HTTP `422`.
  - Never writes plaintext passwords to PostgreSQL `audit_events` or standard bootstrap output unless `--show-password` is explicitly passed once.
- **Persistent QA Organization & Data:**
  - **Login Email:** `qa.owner@nbos-qa.example`
  - **Password Storage:** Stored locally in gitignored `D:\NBOS\.env.qa` (and provided directly to the QA operator out-of-band / session summary).
  - **QA Organization:** `NBOS QA Workspace` (`slug`: `nbos-qa-workspace`, `id`: `fa97c613-bd14-4072-a604-69d043c3ab8b`, role: `owner`) with all `6` V1 modules enabled (`tasks`, `erp_core`, `crm`, `finance`, `projects`, `ai_assistant`).
  - **Isolated Competitor Organization:** `Isolated Private Corp` (`slug`: `isolated-private-corp`, `id`: `9f8d033a-3a0b-4eaa-b340-38b34db361b5`) owned by `isolated.tenant@nbos-other.example` with lead `CONFIDENTIAL_OTHER_TENANT_LEAD` to enable cross-tenant boundary checks.
  - **Idempotency Verified:** Running `scripts/bootstrap_qa.py` a second time reuses the exact same organizations/users without duplicating seeded CRM/ERP/Finance/Project/Task/RAG rows.

---

## 2. Starting & Accessing the Local QA Stack

Run the following PowerShell commands to launch PostgreSQL 16, FastAPI (`nbos_qa`), and Next.js (`127.0.0.1:3000`):

```powershell
# 1. Ensure PostgreSQL 16 is running
D:\pg16_nbos\pgsql\bin\pg_ctl.exe -D D:\pg16_nbos\data start

# 2. Terminal A — FastAPI API Server (port 8000, persistent nbos_qa DB)
Set-Location D:\NBOS\apps\api
$env:ENVIRONMENT = "development"
$env:DATABASE_URL = "postgresql+asyncpg://nbos:nbos_ci_password@127.0.0.1:5432/nbos_qa"
$env:JWT_SECRET_KEY = "nbos-local-qa-secret-key-with-more-than-thirty-two-chars"
$env:CORS_ORIGINS = '["http://127.0.0.1:3000","http://localhost:3000"]'
$env:LLM_PROVIDER = "none"
$env:EMBEDDING_PROVIDER = "none"
.\.venv\Scripts\uvicorn.exe nbos.main:app --host 127.0.0.1 --port 8000

# 3. Terminal B — Next.js Frontend (port 3000)
Set-Location D:\NBOS\apps\web
$env:TEMP = "D:\nbos_tmp"; $env:TMP = "D:\nbos_tmp"
.\node_modules\.bin\next.cmd start -H 127.0.0.1 -p 3000
```

**Important URL Requirement:** Open **`http://127.0.0.1:3000/login`** (matching `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000` built into `.next`) so Chrome treats UI and API as same-site and persists `HttpOnly` auth cookies + `nbos_csrf_token`.

---

## 3. Authentication & Session Validation Results

| Check Performed | Mechanism Verified | Result |
|---|---|---|
| Unauthenticated `/app` access | Direct navigation when logged out | Redirects cleanly to `/login` (`PASS`). |
| Invalid password login attempt | Browser submit `WrongPass!9999` | Displays clean UI error banner without stack traces or internal errors (`PASS`). |
| `.local` reserved domain email rejection | Browser submit before fix | `LoginRequest` (`EmailStr`) returned `422` ("special-use or reserved name"); QA script updated to `.example` + schema guard (`PASS`). |
| Valid QA login & cookie flags | CDP & Playwright cookie audit after login on `127.0.0.1:3000` | Verified `nbos_access_token` (`HttpOnly`, `SameSite=Lax`, `/`), `nbos_refresh_token` (`HttpOnly`, `SameSite=Lax`, `/api/v1/auth`), `nbos_csrf_token` (`HttpOnly=false`, `SameSite=Lax`, `/`) (`PASS`). |
| Full page reload persistence | `page.reload()` on `/app` | Session refreshes seamlessly via `HttpOnly` cookie + `X-NBOS-CSRF` (`PASS`). |
| CSRF-less mutation rejection | Browser `fetch` `POST /api/v1/auth/logout` omitting `X-NBOS-CSRF` | Rejected with HTTP `403` (`PASS`). |
| Refresh token rotation & session revocation | `tests/test_auth_and_security.py` + `tests/test_prompt07_release_validation.py` | Old refresh token fails `401` after rotation; revoked session blocked immediately (`PASS`). |
| Password reuse & wrong current password | `tests/test_prompt09_release_qa.py::test_prompt09_password_reuse_and_audit_auth_events` | Reusing current password returns `422`; wrong current password returns `401` & writes `auth.password.change` `denied` audit event (`PASS`). |
| Rate limiting on `/login` & `/change-password` | `tests/test_auth_and_security.py` + `enforce_login_rate_limit` on `/change-password` | Exceeding threshold returns HTTP `429` (`PASS`). |
| Sign out flow & session clearing | UI `Sign Out` button -> reload `/app` | Redirects to `/` / `/login` and blocks `/app` back-navigation (`PASS`). |
