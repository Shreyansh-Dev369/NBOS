# NBOS Testing Strategy & Verification Guide

## 1. Backend Quality & Test Suites (`apps/api`)

### Static Checks

```bash
cd apps/api
ruff check src alembic tests
mypy src
```

### Isolated Unit & API Suite (No External Database Required)

When `NBOS_TEST_DATABASE_URL` is unset, Pytest runs against an isolated in-memory SQLite (`sqlite+aiosqlite:///:memory:`) schema. This verifies FastAPI routing, Argon2id hashing, token rotation, CSRF protection, rate limiting, RBAC permissions, module dependencies, AI unconfigured state, and cross-tenant isolation rules.

> **Important Honesty Note:** Isolated SQLite runs do **not** verify PostgreSQL-specific DDL, Alembic migrations, `JSONB`, or `pgvector` operations. Real PostgreSQL + `pgvector` verification runs in CI (or locally whenever a PostgreSQL URL is supplied).

```bash
cd apps/api
pytest -v
```

### Real PostgreSQL + pgvector Integration Run

With PostgreSQL + `pgvector` running (via Docker Compose or CI service container):

```bash
cd apps/api
set NBOS_TEST_DATABASE_URL=postgresql+asyncpg://nbos:nbos_dev_password_change_me@localhost:5432/nbos
alembic upgrade head
pytest -v
```

## 2. Frontend Quality & Tests (`apps/web`)

```bash
cd apps/web
npm run lint
npm run typecheck
npm test
npm run build
```

## 3. End-to-End Smoke & Full-Stack Workflow Checks (Playwright)

Playwright is configured in `apps/web/playwright.config.ts` with two specs:
- `apps/web/e2e/foundation.spec.ts` — UI smoke check verifying landing page and registration routing against Next.js standalone/production server.
- `apps/web/e2e/phase2-workflow.spec.ts` — Complete Phase 2 end-to-end business OS journey executed in CI `e2e-full-stack` against PostgreSQL 16 (`pgvector/pgvector:pg16`), FastAPI, and Next.js (`E2E_FULL_STACK=1`).
- `apps/web/e2e/phase3-ai.spec.ts` — Phase 3 AI Assistant, Knowledge Base document upload/chunking/deletion, Action Approval queue, Usage dashboard, and cross-tenant isolation workflows (`E2E_FULL_STACK=1`).

Also note the helper scripts [scripts/verify_postgres.ps1](../scripts/verify_postgres.ps1) and [scripts/verify_postgres.sh](../scripts/verify_postgres.sh) for single-command Docker PostgreSQL 16 + `pgvector` migration and Pytest runs on any host with Docker installed.

To run locally after installing PostgreSQL + `pgvector` and Chromium:

```bash
# Terminal 1: FastAPI API with applied Alembic migrations
cd apps/api
alembic upgrade head
uvicorn nbos.main:app --host 127.0.0.1 --port 8000

# Terminal 2: Production Next.js server
cd apps/web
npm run build
npm run start

# Terminal 3: Playwright full-stack tests
cd apps/web
npx playwright install chromium
E2E_FULL_STACK=1 npm run test:e2e
```
