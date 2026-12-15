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

## 3. End-to-End Smoke Checks (Playwright)

Playwright is configured in `apps/web/playwright.config.ts` with `apps/web/e2e/foundation.spec.ts` and runs automatically in `.github/workflows/ci.yml` (`npx playwright install chromium --with-deps` + `npx playwright test`).

To run locally after installing Chromium:

```bash
cd apps/web
npx playwright install chromium
npm run build
npm run start
# In a second terminal:
npm run test:e2e
```
