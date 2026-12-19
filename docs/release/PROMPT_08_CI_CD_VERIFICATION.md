# PROMPT 08 — CI/CD & REPRODUCIBLE PIPELINE VERIFICATION

**Verification Date:** 2026-12-19  
**Workflows:** `.github/workflows/ci.yml`, `.github/workflows/live-ai-smoke.yml`  
**Remote CI Status on HEAD:** **PARTIAL** (All pipeline checks passed locally on real PostgreSQL 16 + Next.js; remote GitHub Actions run pending push to `origin/main`)

---

## 1. Root-Cause Investigation of Remote CI Run `50089243131`

Before Prompt 08 changes, the last remote GitHub Actions run on `origin/main` (`74343b1`, Run ID `50089243131`, 2026-12-17) failed inside `backend-quality-and-postgres` and `e2e-full-stack` at PostgreSQL Alembic migration execution.

Reproducing the exact CI migration sequence locally against PostgreSQL `16.16` exposed the root causes, all now fixed:

1. `alembic_version.version_num` defaulted to `VARCHAR(32)` and overflowed at `0010_crm_erp_finance_v1_enhancements` (36 chars) -> fixed in `apps/api/alembic/env.py` (`VARCHAR(64)`).
2. `CORS_ORIGINS` in `.github/workflows/ci.yml` `e2e-full-stack` previously broke `pydantic-settings 2.15.0` list parsing -> fixed in both `.github/workflows/ci.yml` (valid JSON array) and `apps/api/src/nbos/core/config.py` (`NoDecode` supporting CSV or JSON).
3. `frontend-quality-and-build` and `e2e-full-stack` previously risked masking server boot failures or hitting parallel Playwright flakiness -> hardened with readiness polling loops, `trap` process cleanup, explicit exit-on-timeout, `npm audit --audit-level=high`, and `--workers=1`.

---

## 2. CI/CD Pipeline Hardening Summary

### `.github/workflows/ci.yml`

- **`backend-quality-and-postgres`:** Runs `pgvector/pgvector:pg16` health-checked service, `scripts/validate_env.py` (`LLM_PROVIDER=none`, `EMBEDDING_PROVIDER=none`), `ruff check src alembic tests`, `mypy src`, `alembic upgrade head -> downgrade base -> upgrade head`, explicit PostgreSQL 16 / `pgvector` / `alembic_version` / table-count SQL assertion, `ENVIRONMENT=staging COOKIE_SECURE=true validate_env.py` guard test, and full `pytest -v` against PostgreSQL 16.
- **`frontend-quality-and-build`:** Runs `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm audit --audit-level=high`, `npm run build`, and Playwright `e2e/foundation.spec.ts` against a health-checked Next.js server.
- **`e2e-full-stack`:** Boots `pgvector/pgvector:pg16`, applies `alembic upgrade head`, builds Next.js, waits for `/api/v1/health` and Next.js HTTP 200 readiness, and runs `npx playwright test --workers=1` across all 8 full-stack specs with `LLM_PROVIDER=none`.
- **`security-hygiene`:** Blocks any committed `.env*` secret files (excluding `.env.example`).

### `.github/workflows/live-ai-smoke.yml` (New Protected Manual Workflow)

- Triggers **only** on `workflow_dispatch` (never on pull requests), keeping vendor API secrets isolated from PR CI.
- Uses GitHub Actions secrets (`GEMINI_API_KEY`, `OPENAI_API_KEY`) against a `pgvector/pgvector:pg16` service to verify live chat completion, token accounting, and embedding dimensions.

---

## 3. Local End-to-End CI Parity Results

Every check defined in `.github/workflows/ci.yml` was executed locally against live PostgreSQL `16.16` + `pgvector 1.0.0` (where applicable):

| Pipeline Check | Command / Environment | Observed Result |
| --- | --- | --- |
| Env guard (`test` & `staging`) | `python scripts/validate_env.py` (negative + positive matrix) | **PASS** (exit `0` valid; exit `1` missing DB/insecure cookie/missing key) |
| Backend lint & strict types | `ruff check src alembic tests` & `mypy src` | **PASS** (`98 source files`, 0 issues) |
| Alembic upgrade/downgrade/upgrade | `nbos_test` (PostgreSQL 16.16 + `pgvector 1.0.0`) | **PASS** (`0013_v1_release_hardening (head)`, `varchar(64)`, `60` tables) |
| Backend full test suite | `pytest -v` (`NBOS_TEST_DATABASE_URL` = PG 16.16) | **PASS** (`53 passed in 192.07s`) |
| Frontend lint & typecheck | `npm run lint` & `npm run typecheck` | **PASS** (0 errors) |
| Frontend Vitest suite | `npx vitest run --maxWorkers=1` | **PASS** (`14 files`, `47 tests` in `28.72s`) |
| Frontend dependency audit | `npm audit --audit-level=high` | **PASS** (`found 0 vulnerabilities`) |
| Frontend production build | `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000 npm run build` | **PASS** (`44/44` static/SSG + dynamic routes) |
| Full-stack Playwright E2E | `E2E_FULL_STACK=1 npx playwright test --workers=1` (PG 16 + FastAPI + Next.js) | **PASS** (`8 passed (3.4m)`) |
| Remote GitHub Actions Trigger | `gh` CLI / `GITHUB_TOKEN` unconfigured locally; commits ahead of `origin/main` | **BLOCKED (unpushed)** |
