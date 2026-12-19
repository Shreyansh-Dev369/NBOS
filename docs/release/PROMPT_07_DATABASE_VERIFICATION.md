# PROMPT 07 — DATABASE & POSTGRESQL 16 / PGVECTOR VERIFICATION

**Scope:** Phases 3 & 4 — Full schema/model integrity audit, concurrency & timezone fixes, Alembic migration verification (`0001`–`0013_v1_release_hardening`), and PostgreSQL 16 + `pgvector` release gate status.

---

## 1. Schema, Constraint & Transaction Integrity Audit (Phase 3)

Inspection of ORM definitions (`apps/api/src/nbos/db/models/`) and service transactions identified and resolved the following data-integrity issues:

| Area | Finding | Fix Implemented | Files |
| --- | --- | --- | --- |
| Schema vs. Model Parity | `0001_initial_foundation.py` defined `ai_execution_records.model` as `String(100)` whereas `integrations_ai.py` declared `String(120)`. | Added reversible Alembic revision `0013_v1_release_hardening` altering column length `100 -> 120` (and `120 -> 100` on downgrade). | [0013_v1_release_hardening.py](file:///D:/NBOS/apps/api/alembic/versions/0013_v1_release_hardening.py) |
| Lead & Deal Concurrency | `convert_lead()` queried the lead without row locking and used `.scalar_one()`, while `create_project_from_deal()` risked race duplicates on retry. | Added `.with_for_update()` on lead/deal fetches, `.scalar_one_or_none()` for converted contacts, and `IntegrityError` savepoint recovery for deal-to-project creation. | [crm_service.py](file:///D:/NBOS/apps/api/src/nbos/services/crm_service.py) |
| Invoice Number Collisions | Parallel `create_invoice()` calls inside the same organization could collide on `uq_finance_inv_org_num`. | Added a 3-attempt savepoint retry loop on `IntegrityError` before surfacing conflict errors. | [finance_service.py](file:///D:/NBOS/apps/api/src/nbos/services/finance_service.py) |
| Organization Timezones | Finance invoice/overdue dates, ERP timestamps, and AI overdue action filters used server-local `date.today()`. | Switched date calculations to `org_today(tenant.organization_timezone)` consistently (`_to_invoice_read(..., today=...)`). | [finance_service.py](file:///D:/NBOS/apps/api/src/nbos/services/finance_service.py), [erp.py](file:///D:/NBOS/apps/api/src/nbos/api/v1/erp.py), [ai_action_service.py](file:///D:/NBOS/apps/api/src/nbos/services/ai_action_service.py) |
| Agent Approval Replay Race | Concurrent `/approve` calls could both observe `status == "pending"` prior to commit. | Implemented atomic conditional claim (`UPDATE ... WHERE id=... AND status=='pending' VALUES status='executing'`) + post-rollback failure isolation; added `commit: bool = True` for workflow nested savepoints. | [ai_action_service.py](file:///D:/NBOS/apps/api/src/nbos/services/ai_action_service.py), [workflow_service.py](file:///D:/NBOS/apps/api/src/nbos/services/workflow_service.py) |
| Mixed-Dimension `pgvector` Queries | `ai_knowledge_chunks.embedding` uses untyped `Vector(None)` to support different embedding dimensions per tenant/model; unfiltered PostgreSQL `<=>` fails with dimension mismatch errors when comparing rows of different sizes. | Gated `cosine_distance` in a SQL `CASE` expression matching `organization_id` AND `embedding_dim == query_dim`, preventing PostgreSQL from evaluating distance on foreign or mismatched-dimension vectors. | [rag_service.py](file:///D:/NBOS/apps/api/src/nbos/services/rag_service.py) |
| Soft-Delete / Archived Filtering | Global search returned archived CRM leads alongside active leads. | Added `CRMLead.is_archived.is_(False)` filter in search queries. | [search_service.py](file:///D:/NBOS/apps/api/src/nbos/services/search_service.py) |
| Financial Arithmetic | Verified all invoice line-item totals, discounts, tax rates, balance due, payments, and AR reports use `Decimal` quantization and server-side validation. | Covered by existing Finance unit tests and Prompt 07 release integration tests. | [finance_service.py](file:///D:/NBOS/apps/api/src/nbos/services/finance_service.py), [test_prompt07_release_validation.py](file:///D:/NBOS/apps/api/tests/test_prompt07_release_validation.py) |

### Verified Baseline Relational Guarantees

- **Multi-Tenant Foreign Keys & Uniqueness:** Core tenant-owned entities carry `organization_id` foreign keys and organization-scoped unique/check constraints (`Membership`, `Role`, `CRMLead`, `ERPCustomer`, `Invoice`, `Payment`, `Project`, `Task`, `AIKnowledgeSource`, `AIActionProposal`).
- **Financial Idempotency & Immutability:** `Payment` records enforce idempotency keys per invoice/organization; finalized invoices prevent draft-only mutations.

---

## 2. Alembic Migration & Offline PostgreSQL DDL Verification

| Check | Command (`apps/api`) | Observed Output | Status |
| --- | --- | --- | --- |
| PostgreSQL Upgrade SQL | `DATABASE_URL=postgresql+asyncpg://postgres:postgres@localhost:5432/nbos alembic upgrade head --sql` | Exit `0`, `1,245` SQL lines generated across `0001_initial_foundation` -> `0013_v1_release_hardening` (`PostgresqlImpl`) | **PASS (Offline DDL)** |
| PostgreSQL Downgrade SQL | `DATABASE_URL=postgresql+asyncpg://postgres:postgres@localhost:5432/nbos alembic downgrade head:base --sql` | Exit `0`, `180` SQL lines generated stepping from `0013_v1_release_hardening` cleanly to base | **PASS (Offline DDL)** |
| SQLite Direct Alembic Dialect Note | Live `alembic upgrade head` against SQLite | `0007_ai_rag_and_assistant.py:98` calls `op.create_foreign_key(...)` directly without SQLite batch mode (`NotImplementedError` under SQLite). SQLite dev/test suites bootstrap schemas via `Base.metadata.create_all`; full Alembic chain targets PostgreSQL 16. | Documented Constraint |

---

## 3. PostgreSQL 16 + `pgvector` Runtime Release Gate (Phase 4)

- **Local Environment Status:** **BLOCKED** — Neither `docker`, `psql`, nor a local PostgreSQL 16 service is installed in this Windows execution environment ([scripts/verify_postgres.ps1](file:///D:/NBOS/scripts/verify_postgres.ps1) exits with `"Docker is not installed or not in PATH"`).
- **Local `pytest` Result for PG Integration Test:** `tests/test_postgres_pgvector_integration.py::test_postgres_pgvector_multidim_isolation_and_concurrency` executed under `pytest -v` and reported **`SKIPPED`** cleanly because `NBOS_TEST_DATABASE_URL` is not configured with a `postgresql` DSN.
- **Automated Verification Artifacts Implemented for Real PostgreSQL 16 + `pgvector`:**
  1. **Dedicated Integration & Concurrency Test:** [test_postgres_pgvector_integration.py](file:///D:/NBOS/apps/api/tests/test_postgres_pgvector_integration.py) tests:
     - `CREATE EXTENSION IF NOT EXISTS vector` & `pg_extension` presence check.
     - Multi-tenant, multi-dimension (`4d` Tenant B + `8d` Tenant A) chunk storage and hybrid `pgvector_hybrid` retrieval isolation.
     - Concurrent PostgreSQL invoice creation (`asyncio.gather`) verifying unique invoice numbering under contention.
     - Concurrent approval contention (`asyncio.gather`) asserting strict `[200, 409]` single-execution semantics.
  2. **Hardened CI Pipeline:** [.github/workflows/ci.yml](file:///D:/NBOS/.github/workflows/ci.yml) configures `pgvector/pgvector:pg16` service containers for both:
     - `backend-quality-and-postgres`: runs `alembic upgrade head -> alembic downgrade base -> alembic upgrade head` and `pytest -v` with `NBOS_TEST_DATABASE_URL=postgresql+asyncpg://nbos:nbos_ci_password@localhost:5432/nbos_test`.
     - `e2e-full-stack`: runs `alembic upgrade head` against `pgvector/pgvector:pg16`, boots `uvicorn` + `next start`, and runs full Playwright E2E.

> [!IMPORTANT]
> Per release-gate rules, offline DDL generation and SQLite test passes do **not** satisfy live PostgreSQL 16 runtime verification. Running the `NBOS CI` workflow on GitHub Actions (or executing [scripts/verify_postgres.ps1](file:///D:/NBOS/scripts/verify_postgres.ps1) on a host with Docker Compose) remains required before signing off the live PostgreSQL 16 + `pgvector` release gate in production.
