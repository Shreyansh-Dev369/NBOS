# NBOS Version 1 — Prompt 09 Automated Tests, Build & Backup Evidence

**Execution Date:** 2026-12-20  
**Target Branch / Baseline:** `main` (from `214c63b`)

---

## 1. Environment Configuration & Hygiene Checks

| Check | Exact Command | Observed Output | Status |
|---|---|---|---|
| Env validation (dev) | `apps/api/.venv/Scripts/python.exe scripts/validate_env.py` | `NBOS environment configuration is valid.` (`exit 0`) | **PASS** |
| Env validation (staging) | `ENVIRONMENT=staging COOKIE_SECURE=true JWT_SECRET_KEY=<32+ chars> python scripts/validate_env.py` | `NBOS environment configuration is valid.` (`exit 0`) | **PASS** |
| Git ignore verification | `git check-ignore -v .env.qa` | `.gitignore:26:.env.*	.env.qa` | **PASS** |

---

## 2. Backend Quality, Migrations & Live PostgreSQL 16 + `pgvector` Tests

| Check | Exact Command (in `D:\NBOS\apps\api`) | Result |
|---|---|---|
| **Ruff Lint** | `.\.venv\Scripts\python.exe -m ruff check src alembic tests ..\..\scripts\bootstrap_qa.py` | `All checks passed!` (`exit 0`) |
| **Mypy Strict Typecheck (API)** | `.\.venv\Scripts\python.exe -m mypy src` | `Success: no issues found in 98 source files` (`exit 0`) |
| **Mypy Typecheck (QA Script)** | `.\.venv\Scripts\python.exe -m mypy ..\..\scripts\bootstrap_qa.py` | `Success: no issues found in 1 source file` (`exit 0`) |
| **Alembic Full Schema Lifecycle** | `alembic upgrade head && alembic downgrade base && alembic upgrade head` on `nbos_test` (PG16 + `pgvector 1.0.0`) | Clean `0001_initial_foundation` -> `0013_v1_release_hardening` -> `base` -> `0013_v1_release_hardening` (`exit 0`) |
| **Full Backend Pytest Suite** | `NBOS_TEST_DATABASE_URL=postgresql+asyncpg://nbos:nbos_ci_password@127.0.0.1:5432/nbos_test .\.venv\Scripts\python.exe -m pytest -v` | **`57 passed` in `115.03s` (`0 failed`, `0 skipped`) across all 21 test modules**, including `test_postgres_pgvector_integration.py` (2 tests) & `test_prompt09_release_qa.py` (4 new tests) |

### Backend Test Inventory Verified (57 / 57 Passing)

- `test_ai_assistant_actions_usage.py` (3)
- `test_ai_rag.py` (2)
- `test_auth_and_security.py` (3)
- `test_crm.py` (2)
- `test_dashboard_and_cross_module.py` (1)
- `test_erp.py` (2)
- `test_finance.py` (2)
- `test_health_and_errors.py` (2)
- `test_modules_and_ai.py` (5)
- `test_postgres_pgvector_integration.py` (2)
- `test_projects.py` (2)
- `test_prompt04_business_workflows.py` (3)
- `test_prompt05_project_task_workflows.py` (4)
- `test_prompt06_ai_intelligence.py` (5)
- `test_prompt07_release_validation.py` (3)
- `test_prompt08_providers_and_workflows.py` (4)
- `test_prompt09_release_qa.py` (4 — added in Prompt 09)
- `test_rbac_and_invitations.py` (1)
- `test_shell_search_and_profile.py` (3)
- `test_tasks.py` (2)
- `test_tenant_isolation.py` (2)

*(SQLite was NOT used anywhere; 100% of pytest runs executed against PostgreSQL 16.16 + `pgvector` `1.0.0`.)*

---

## 3. Frontend Quality, Build & Browser E2E Verification

| Check | Exact Command (in `D:\NBOS\apps\web`, `TEMP`/`TMP` on `D:\nbos_tmp`) | Result |
|---|---|---|
| **ESLint** | `.\node_modules\.bin\eslint.cmd .` | `0` errors (`exit 0`) |
| **TypeScript Strict Check** | `.\node_modules\.bin\tsc.cmd --noEmit` | `0` errors (`exit 0`) |
| **Vitest Suite** | `.\node_modules\.bin\vitest.cmd run --maxWorkers=1` | **`14` test files passed, `47` tests passed in `21.85s`** |
| **Next.js Production Build** | `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000 .\node_modules\.bin\next.cmd build` | **Next.js `16.5.1` compiled cleanly (`44/44` static pages + dynamic & `/api/contact` routes)** |
| **Full-Stack Playwright E2E** | `E2E_FULL_STACK=1 E2E_BASE_URL=http://127.0.0.1:3000 .\node_modules\.bin\playwright.cmd test --workers=1` (live FastAPI on `nbos_test` + Next.js) | **`8 passed` in `2.2m` (`0 failed`, `0 skipped`)**: `foundation.spec.ts`, `phase2-workflow.spec.ts`, `phase3-ai.spec.ts`, `prompt03-shell-dashboard.spec.ts`, `prompt04-business-workflows.spec.ts`, `prompt05-project-task-workflows.spec.ts`, `prompt06-ai-intelligence.spec.ts`, `prompt07-v1-release.spec.ts` |
| **Live 19-Route QA Audit** | `qa_browser_audit.mjs` against persistent `nbos_qa` (`qa.owner@nbos-qa.example`) | **`19/19` routes passed**, `0` console/page/HTTP errors, `0` mobile/desktop overflow (`layoutWarnings: []`), cookies & CSRF verified, cross-tenant IDOR `403`, audit `DELETE -> 405` |

---

## 4. PostgreSQL 16 + `pgvector` Backup, Restore & Migration Rollback Verification

Executed on live persistent QA database `nbos_qa`:

1. **Backup (`pg_dump`):** `pg_dump.exe -h 127.0.0.1 -p 5432 -U postgres -F c -f <scratch>\nbos_qa.dump nbos_qa` -> **`235,505` bytes**, `exit 0`.
2. **Clean Restore (`pg_restore`):** Created clean `nbos_qa_restore_test`, restored archive -> verified **exact table parity**: `users=2`, `orgs=2`, `leads=3`, `invoices=2`, `projects=2`, `tasks=5`, `audit_events=45`, `pgvector_ver=1.0.0`.
3. **Migration Rollback Verification:** On `nbos_qa_restore_test`, ran `alembic downgrade -1` (`0013_v1_release_hardening -> 0012_prompt06_ai_intelligence`) and `alembic upgrade head` (`0012 -> 0013`) cleanly (`exit 0`).
4. **Vector Retrieval After Restore:** Dumped & restored `vector(3)` test relation (`exact_match` + `orthogonal`) in `nbos_qa_restore_test`; cosine similarity query `1 - (vec <=> '[0.98,0.02,0]'::vector)` returned `exact_match = 0.999792` ranked `#1` above `orthogonal = 0.020404`, then dropped scratch DB and archive files.
