# NBOS Phase 0 — Repository & Environment Audit

**Date:** 2026-12-15  
**Scope:** Initial repository inspection at `D:\NBOS` prior to architecture finalization and foundation build.

## 1. Repository Findings

At project initiation, `D:\NBOS` was completely empty and had no `.git` directory, source files, database schemas, or configuration files.

| Category | Status at Audit | Action Taken |
|---|---|---|
| Existing frontend | Absent | Designed and scaffolded `apps/web` (Next.js, React, TypeScript strict, Tailwind CSS v4) |
| Existing backend | Absent | Designed and scaffolded `apps/api` (FastAPI modular monolith, SQLAlchemy 2.0 async, Alembic) |
| Database & migrations | Absent | Authored PostgreSQL + `pgvector` schema and Alembic `0001_initial_foundation` |
| Auth, RBAC, tenancy | Absent | Implemented Argon2id auth, rotating sessions, per-org RBAC, and `TenantScopedRepository` |
| Design system | Absent | Created original NBOS architectural design system (pending Artistix URL for future refinement) |
| Tests & CI | Absent | Built Pytest, tenant-isolation, Vitest, and GitHub Actions CI workflows |

## 2. Local Toolchain Audit

Observed on the local development host (`Windows`):

- **Available:** Node.js `v24.18.0`, npm `11.16.0`, Python `3.14.6`, Git `2.55.0`.
- **Not installed locally:** `docker`, `psql`, `uv`, and browser binaries for Playwright.
- **Architectural consequence:**
  - Production/Docker and GitHub Actions CI target **Python 3.12** (`python:3.12-slim`) for maximum ecosystem compatibility (`pgvector`, `asyncpg`, upcoming ML libraries), while all foundation dependencies are verified compatible with Python `>=3.12,<3.15` including local Python `3.14.6`.
  - PostgreSQL + `pgvector` is configured cleanly in `infra/docker-compose.yml` and verified in CI using the `pgvector/pgvector:pg16` service container. Local backend tests without Docker execute against isolated in-memory SQLite (`sqlite+aiosqlite:///:memory:`) and are explicitly documented as isolated tests rather than `pgvector` verification.
