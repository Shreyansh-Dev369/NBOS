# NBOS Version 1 — Prompt 09 Complete V1 Audit & Claim-to-Evidence Matrix

**Audit Date:** 2026-12-20  
**Starting Baseline Commit:** `214c63bb67ab2cb97777303cac32fa4121874e1f` (`214c63b`) on branch `main`  
**Database Engine Verified:** PostgreSQL 16.16 + `pgvector` `1.0.0` (`D:\pg16_nbos`)  
**Scope:** Independent source, schema, API, UI, security, backup, and release-documentation audit of NBOS V1 (no V2 feature work started).

---

## 1. Repository Baseline Verification

- Confirmed `HEAD` at start of Prompt 09 was `214c63bb67ab2cb97777303cac32fa4121874e1f` on branch `main` with a clean working tree.
- Confirmed installed local prerequisites and external service state:
  - Python 3.14.6 (`apps/api/.venv`), Alembic (`0001_initial_foundation` through `0013_v1_release_hardening`), PostgreSQL 16.16 + `pgvector` `1.0.0`.
  - Node.js v24.18.0 (`apps/web`), Next.js `16.5.1` (`46` route files: `45` `page.tsx` + `1` `route.ts`, compiling `44` static pages plus dynamic/API routes), Vitest `5.1.2`, Playwright `1.66.0` with headless Chromium/Chrome.
  - External providers/tooling: `GEMINI_API_KEY` and `LLM_API_KEY` unset; `OPENAI_API_KEY` present in Windows environment but returning HTTP `401` on `GET https://api.openai.com/v1/models`; `vercel` CLI `65.11.0` logged out; `gh` CLI absent.

---

## 2. Independent Codebase Inventory (Verified vs Documented)

| Component | Prior Document Claim | Observed Reality in Source | Status / Action |
|---|---|---|---|
| Permissions catalog | Various V1 role & permission docs | `37` permissions in `PERMISSION_CATALOG`; `4` system roles (`owner`, `admin`, `manager`, `employee`) | Fixed `admin` accidentally receiving `org.update` and updated `manager` description in `permissions.py` |
| Modules | 6 V1 core modules | `6` modules in `MODULE_CATALOG`: `tasks`, `erp_core`, `crm`, `finance`, `projects`, `ai_assistant` | Verified |
| Schema & migrations | Prompt 07/08 DB docs | `13` Alembic revisions (`0001`–`0013`), `59` ORM tables (`60` PostgreSQL public tables including `alembic_version`) | `docs/DATABASE_SCHEMA.md` only documents through `0008` (7 `0012` AI tables missing); recorded as doc discrepancy |
| FastAPI surface | Backend API router overview | `18` router modules registered under `/api/v1`, `187` routes across `98` backend `.py` source files | Fixed 4 missing permission checks on endpoints; recorded `docs/API_REFERENCE.md` drift |
| Next.js surface | Prior Prompt 07 docs said "44 route files" | `46` route files (`45` `page.tsx` + `1` `route.ts` `/api/contact`); Next.js `next build` emits `44` prerendered routes + dynamic `[id]` + `/api/contact` | Discrepancy clarified accurately |
| Automated tests (baseline -> final) | Baseline Prompt 08 tests | `53` -> `57` backend pytest tests (`21` files on PG16 + `pgvector`), `47` Vitest tests (`14` files), `8` Playwright E2E specs | Expanded with `tests/test_prompt09_release_qa.py` (`+4` tests covering Prompt 09 fixes) |

---

## 3. Claim-to-Evidence Verification Matrix

| Document & Claim | Verification Method | Observed Result | Prompt 09 Action / Outcome |
|---|---|---|---|
| **Prompt 07/08 Auth & Session Security:** `NBOS_V1_SYSTEM_ARCHITECTURE.md:79` claims refresh-token replay detection + `X-Correlation-ID` header | Inspected `auth_service.py`, `main.py`, browser cookies | `main.py` uses `X-Request-ID` (not `X-Correlation-ID`); refresh rotation rejects reused old token with `401` by hash mismatch rather than family-wide theft revocation | Documented accurate behavior; added rate limiting on `/auth/change-password`, denied audit logs on wrong password/invalid refresh, password reuse rejection (`422`), `password_needs_rehash` |
| **Prompt 07 Security Review (`admin` role):** Claims least-privilege `admin` excludes `org.update` | Read `apps/api/src/nbos/domain/permissions.py` | **INCORRECT CLAIM:** `admin` had filtered out `org.update` and then re-appended `if c == "org.update"` | Fixed `permissions.py` so `admin` excludes `org.update` and removed misleading `views audit logs` text from `manager` |
| **Prompt 08 PostgreSQL & Migrations:** Claims full `alembic upgrade/downgrade/upgrade` & PG16 + pgvector parity | Executed `alembic upgrade head -> downgrade base -> upgrade head` + full 57-test suite on local PG16 | **VERIFIED:** Clean schema lifecycle `0001..0013` and `57/57` passing PG16 tests | Added separate `nbos_qa` database so test fixture `drop_all` never wipes persistent QA data |
| **Prompt 08 AI Providers & Configuration Docs:** Docs claim `gemini-embedding-001` & accurate config flags | Read `docs/AI_PROVIDER_CONFIGURATION.md`, `DEVELOPMENT_SETUP.md`, `AI_API_REFERENCE.md` | Found stale `text-embedding-004` references in docs and `ai.manage` permission naming drift | Updated `AI_PROVIDER_CONFIGURATION.md`, `DEVELOPMENT_SETUP.md`, `AI_API_REFERENCE.md`, and live `apps/web/src/data/marketing/resources-data.ts` |
| **Prompt 08 Live AI Provider Gate:** External Gemini/OpenAI inference & embeddings | Probed `OPENAI_API_KEY` against OpenAI `/v1/models` and checked Gemini env vars | **BLOCKED:** `GEMINI_API_KEY`/`LLM_API_KEY` unset; `OPENAI_API_KEY` returned HTTP `401`. Unconfigured fallback (`503` + UI banner) verified honestly | Remains `BLOCKED` on valid external API key; never fabricated AI responses |
| **Prompt 06/08 MCP Security & Threat Model:** Threat model claims `64 KB` truncation and full SSRF blocking | Inspected `ai/security.py`, `ai/mcp_client.py`, `mcp_service.py` | Code truncates at `32_768` bytes (`32 KB`); IPv6 AWS IMDS (`fd00:ec2::254`) and NAT64 (`64:ff9b::/96`) bypassed SSRF check; `structuredContent` bypassed redaction | Fixed IPv6/NAT64 SSRF checks, added `_sanitize_structured_value`, caught `SchemaError`, re-checked SSRF when disabling private net, added discovery/exec denial audit events |
| **Prompt 04/05/07 Finance & ERP Concurrency:** Claims atomic invoice/sale/stock transitions & IDOR safety | Inspected `erp_service.py` and `finance_service.py` | Missing `.with_for_update()` on sale/purchase stock updates, cross-tenant `erp_sale_id` check missing in `create_transaction`, draft invoices could be voided, CSV injection unescaped | Fixed all locking, tenant checks, draft void guard, CSV formula sanitization, and added regression tests |
| **Prompt 05/07 CRM, Projects & Tasks:** Claims workflow integrity, notifications & dashboard scoping | Inspected `crm_service.py`, `project_service.py`, `task_service.py`, `dashboard_service.py` | Multiple gaps: missing `tasks.write` on CRM follow-ups, `model_fields_set` ignored on PATCH FK clears, won+project deal reopening unblocked, dashboard `recent_activity` leaked non-permitted entities, `finance` cap on 12 invoices | Fixed all backend service checks, tightened deadline sync permissions, fixed frontend Task complete guard and dashboard overflow |
| **Prompt 08 CI/CD Gate:** Claims GitHub Actions pipeline covers PG16, pgvector, migrations, frontend & E2E | Inspected `.github/workflows/ci.yml` + ran all local equivalents | Pipeline definition verified cleanly (`5` jobs). Remote GitHub Actions run against final Prompt 09 commit not executed locally (`gh` absent, unpushed) | Documented CI alignment as locally reproduced (`PASS` locally) and remote trigger as `BLOCKED` pending push |
| **Prompt 08 Staging & Managed PITR:** Claims documented deployment & backup runbooks | Checked `vercel whoami` and local `pg_dump`/`pg_restore` | `vercel` CLI logged out; no managed staging environment or cloud DB provisioned. Verified local `pg_dump -F c`, `pg_restore`, data parity, `0013` downgrade/upgrade rollback, and `<=>` pgvector retrieval | Cloud Staging and Managed PITR remain `BLOCKED` honestly; local PG16 backup/restore `PASS` |
| **Prompt 07/08 Legacy Reference Docs Drift:** `DATABASE_SCHEMA.md`, `API_REFERENCE.md`, `AI_TOOL_EXECUTION.md`, `NBOS_V1_SYSTEM_ARCHITECTURE.md` | Cross-checked docs against code | `DATABASE_SCHEMA.md` stops at `0008`; `API_REFERENCE.md` lists `tasks.read` for comments instead of `tasks.write`; `AI_TOOL_EXECUTION.md` lists 5 write tools vs 21 total (8 write) tools; `NBOS_AI_SECURITY_THREAT_MODEL.md` cites 64 KB vs 32 KB | Documented explicitly here and in security/final reports without rewriting unrelated docs unnecessarily |

---

## 4. Summary of Prompt 09 Improvements Applied

Across backend (`30` source files), tests (`tests/test_prompt09_release_qa.py`), QA bootstrap (`scripts/bootstrap_qa.py`), frontend (`18` files), `.gitignore`, and docs (`3` platform docs updated + `10` Prompt 09 release docs), all identified security, transactional integrity, auditability, RBAC, and responsive UI defects discovered during this audit were fixed, regression-tested, and verified without weakening any security control or adding V2 features.
