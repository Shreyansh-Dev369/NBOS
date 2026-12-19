# PROMPT 08 — LIVE POSTGRESQL 16 + PGVECTOR VERIFICATION

**Verification Date:** 2026-12-19  
**Starting Baseline:** `6a2e5ac`  
**Target Environment:** Local native PostgreSQL `16.16` (x64) + `pgvector` `1.0.0` (`D:\pg16_nbos`)  
**Verdict:** **PASS**

---

## 1. Infrastructure Setup & Binary Provenance

Because Docker Desktop (`docker` CLI) was not installed on this workstation and `C:` had insufficient free disk space (~0.22–0.42 GB free), a reproducible local PostgreSQL 16.16 + `pgvector` 1.0.0 server was provisioned on `D:\pg16_nbos`:

- **PostgreSQL 16.16 Binaries:** Official EnterpriseDB `postgresql-16.16-4-windows-x64-binaries.zip` (SHA-256 verified: `0e826c1a...`)
- **pgvector 1.0.0 Extension:** Official `vector.v1.0.0-pg16.zip` installed into `D:\pg16_nbos\pgsql`
- **Cluster & Role:** Data directory `D:\pg16_nbos\data`, listening on `127.0.0.1:5432`, superuser role `nbos` (`nbos_ci_password`), database `nbos_test`
- **Connection String:** `postgresql+asyncpg://nbos:nbos_ci_password@127.0.0.1:5432/nbos_test`

### Observed Database & Extension Verification

```sql
SELECT version();
-- PostgreSQL 16.16, compiled by Visual C++ build 1944, 64-bit

CREATE EXTENSION IF NOT EXISTS vector;
SELECT extname, extversion FROM pg_extension WHERE extname = 'vector';
-- extname | extversion
-- --------+-----------
-- vector  | 1.0.0
```

---

## 2. Live PostgreSQL Compatibility Defects Found & Fixed

Running real PostgreSQL 16 + `pgvector` uncovered four real issues that SQLite testing had masked:

1. **Alembic `alembic_version.version_num` `VARCHAR(32)` Overflow (`apps/api/alembic/env.py`):**
   - Alembic's default `alembic_version.version_num` column is `VARCHAR(32)`. Revision ID `0010_crm_erp_finance_v1_enhancements` is 36 characters long, causing `alembic upgrade head` to crash on PostgreSQL (explaining the remote CI run `50089243131` failure on `74343b1`).
   - **Fix:** Added `_ensure_wide_version_column()` in `apps/api/alembic/env.py` so both offline SQL generation and online PostgreSQL migrations create/widen `alembic_version.version_num` to `VARCHAR(64)`.

2. **`VectorCompat` SQLAlchemy Distance Operators (`apps/api/src/nbos/db/base.py`):**
   - `VectorCompat` subclasses `TypeDecorator(impl=JSON)`, which hid `pgvector` comparator methods (`cosine_distance()`, `l2_distance()`, etc.), causing `AttributeError` inside `rag_service.py` on live PostgreSQL queries.
   - **Fix:** Added `VectorCompat.Comparator` delegating `l2_distance`, `max_inner_product`, `cosine_distance`, and `l1_distance` to the dialect's PostgreSQL `Vector` comparator.

3. **PostgreSQL `vector` Extension in Pytest Fixture & JSONB Filter Test (`apps/api/tests/conftest.py`, `test_postgres_pgvector_integration.py`, `test_prompt07_release_validation.py`):**
   - Updated `conftest.py` `db_session_factory` to run `CREATE EXTENSION IF NOT EXISTS vector` when `database_url.startswith("postgresql")`.
   - Fixed JSON upload field (`"content"` -> `"content_text"`) in `test_postgres_pgvector_integration.py` and `test_prompt07_release_validation.py`.
   - Updated JSONB `@>` assertion in `test_postgres_pgvector_integration.py` to use `cast(..., JSONB).contains(...)`.

4. **Mixed-Dimension `vector` Indexing (`test_postgres_pgvector_integration.py`):**
   - Untyped `vector` columns cannot accept a bare `CREATE INDEX ... USING hnsw (embedding vector_cosine_ops)` in `pgvector`; verified partial expression HNSW indexing `((embedding::vector(1536)) vector_cosine_ops) WHERE embedding_dim = 1536`.

---

## 3. Clean DB Creation & Alembic Migration Lifecycle

Executed clean drop, recreate, extension install, full upgrade, full downgrade, and clean re-upgrade against live PostgreSQL 16.16:

```powershell
$pgbin = "D:\pg16_nbos\pgsql\bin"
& "$pgbin\dropdb.exe" -h 127.0.0.1 -p 5432 -U postgres --if-exists nbos_test
& "$pgbin\createdb.exe" -h 127.0.0.1 -p 5432 -U nbos -O nbos nbos_test
& "$pgbin\psql.exe" -h 127.0.0.1 -p 5432 -U postgres -d nbos_test -c "CREATE EXTENSION IF NOT EXISTS vector;"
alembic upgrade head
alembic downgrade base
alembic upgrade head
```

**Observed Output:**
- Migrations applied cleanly: `0001_initial_foundation` through `0013_v1_release_hardening (head)`
- Full `alembic downgrade base` -> `alembic upgrade head` completed with exit code `0`
- `alembic_version.version_num`: `character varying(64)`
- `information_schema.tables` (`table_schema = 'public'`): **60 tables**

---

## 4. Full Pytest & Playwright Verification Against Live PostgreSQL 16

### Backend Quality & Full Test Suite (`NBOS_TEST_DATABASE_URL` = PostgreSQL 16)

```powershell
cd D:\NBOS\apps\api
$env:NBOS_TEST_DATABASE_URL = "postgresql+asyncpg://nbos:nbos_ci_password@127.0.0.1:5432/nbos_test"
.\.venv\Scripts\python.exe -m ruff check src alembic tests
.\.venv\Scripts\python.exe -m mypy src
.\.venv\Scripts\python.exe -m pytest -v
```

- `ruff check src alembic tests`: **All checks passed!**
- `mypy src`: **Success: no issues found in 98 source files**
- `pytest -v`: **53 passed in 192.07s (0:03:12)** — 0 failed, 0 skipped.

Coverage verified live on PostgreSQL 16 + `pgvector`:
- Auth, refresh rotation, cookie CSRF, rate limiting (`test_auth_and_security.py`)
- Multi-tenant isolation & dual-membership RBAC (`test_tenant_isolation.py`, `test_rbac_and_invitations.py`)
- CRM lead conversion, row locking concurrency, deals (`test_crm.py`, `test_prompt04_business_workflows.py`, `test_postgres_pgvector_integration.py`)
- ERP inventory/sales/purchases & Finance invoicing/payments/AR reports (`test_erp.py`, `test_finance.py`, `test_prompt04_business_workflows.py`)
- Projects, subtasks, dependencies, milestones, notifications, audit logs (`test_projects.py`, `test_tasks.py`, `test_prompt05_project_task_workflows.py`, `test_shell_search_and_profile.py`)
- FastAPI lifespan `/health` & `/api/v1/health`, JSONB `@>` operators, `768d`/`1536d`/`3072d` pgvector inserts/queries, partial expression HNSW index, nested savepoint `IntegrityError` recovery (`test_postgres_pgvector_integration.py`)
- RAG ingestion/re-indexing/deletion, controlled AI actions & idempotency, MCP discovery/SSRF (`test_ai_rag.py`, `test_ai_assistant_actions_usage.py`, `test_prompt06_ai_intelligence.py`, `test_prompt07_release_validation.py`, `test_prompt08_providers_and_workflows.py`)

### Live FastAPI + Next.js + PostgreSQL 16 Full-Stack E2E

Started `uvicorn nbos.main:app --host 127.0.0.1 --port 8000` connected to `nbos_test` and Next.js production server (`next build` + `next start -H 127.0.0.1 -p 3000`):
- `GET http://127.0.0.1:8000/api/v1/health`: HTTP `200`, `database_connected: true`, `database_dialect: "postgresql"`
- `npx playwright test --workers=1` (`E2E_FULL_STACK=1`): **8 passed (3.4m)** across all specs (`foundation`, `phase2-workflow`, `phase3-ai`, `prompt03-shell-dashboard`, `prompt04-business-workflows`, `prompt05-project-task-workflows`, `prompt06-ai-intelligence`, `prompt07-v1-release`).

---

## 5. Phase 8 Performance & Backup Recovery Checks on PostgreSQL 16

Benchmarked live HTTP endpoints (2 warmups + 10 timed iterations each) and direct `pgvector` SQL (`201` 1536-dim chunks in a dedicated org with 20 leads, 5 deals, 15 invoices, 5 projects, 25 tasks):

| Operation | Status | Min (ms) | p50 (ms) | p95 (ms) | Max (ms) |
| --- | --- | --- | --- | --- | --- |
| `GET /dashboard/summary` | `200` | 195.77 | 215.79 | 235.69 | 235.69 |
| `GET /search?q=Bench` | `200` | 106.05 | 116.80 | 151.73 | 151.73 |
| `GET /crm/leads` | `200` | 51.84 | 57.02 | 61.39 | 61.39 |
| `GET /crm/deals` | `200` | 47.48 | 51.25 | 51.69 | 51.69 |
| `GET /finance/reports/receivables` | `200` | 50.18 | 52.53 | 58.39 | 58.39 |
| `GET /projects` | `200` | 65.22 | 70.01 | 80.17 | 80.17 |
| `GET /tasks` | `200` | 74.78 | 80.49 | 160.34 | 160.34 |
| `POST /ai/rag/search` (lexical path, `EMBEDDING_PROVIDER=none`) | `200` | 29.16 | 44.00 | 51.86 | 51.86 |
| `pgvector` 1536d `<=>` cosine top-5 SQL (201 chunks) | `OK` | 5.17 | 5.66 | 6.55 | 6.55 |

- **`EXPLAIN (ANALYZE, BUFFERS)` for `pgvector` SQL:**
  - `Index Scan using ix_ai_chunks_org_source on ai_knowledge_chunks` -> `Sort Method: top-N heapsort Memory: 25kB`
  - `Planning Time: 0.283 ms`, `Execution Time: 4.148 ms`
- Observed latencies across all core queries remained below 250 ms; no artificial query caching or unnecessary rewrites were introduced.
- **Logical Backup/Restore Test:** Executed `pg_dump -F c` (`1,207,574` bytes) -> `pg_restore` into `nbos_restore_test` (`exit=0`) with exact row parity (`13 orgs`, `18 users`, `65 leads`, `34 invoices`, `59 tasks`, `200 vec_chunks`, `alembic_head = 0013_v1_release_hardening`) and post-restore `pgvector` top-3 cosine similarity query returning `3` rows.
