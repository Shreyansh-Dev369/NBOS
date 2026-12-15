# Architecture & Engineering Decision Records (ADRs)

## ADR-001: Modular Monolith over Microservices
- **Decision:** Build NBOS Version 1 as a modular monolith (`apps/api` + `apps/web`).
- **Rationale:** Business workflows across CRM, ERP, Finance, Projects, and Tasks share relational entities and ACID transactions. Avoiding microservices eliminates premature distributed network failures, duplicated auth checks, and operational overhead while preserving strict package boundaries inside `src/nbos/`.

## ADR-002: PostgreSQL + pgvector Primary Database
- **Decision:** Standardize on PostgreSQL 16 + `pgvector` with SQLAlchemy 2.0 async and Alembic migrations.
- **Rationale:** Supports strict relational constraints, JSONB extensibility, and tenant-scoped vector similarity in a single ACID store. Isolated SQLite is permitted strictly for unit test execution when no Postgres daemon is running locally, and is never substituted for PostgreSQL in production or CI migration checks.

## ADR-003: Per-Organization System & Custom Roles
- **Decision:** Scope `roles.organization_id` as `NOT NULL` for every role (seeding `owner`, `admin`, `manager`, `employee` per organization upon creation).
- **Rationale:** Eliminates global-vs-tenant role collisions and makes every RBAC query uniformly tenant-scoped.

## ADR-004: Hybrid Cookie + Bearer Token Authentication with CSRF Enforcement
- **Decision:** Issue short-lived JWT access tokens + rotating SHA-256-hashed opaque refresh tokens via `HttpOnly` cookies (with double-submit `X-NBOS-CSRF` + `Origin` checks) while also supporting `Authorization: Bearer` headers for automated API/test clients.
- **Rationale:** Protects browser sessions from XSS token theft and CSRF attacks while enabling ergonomic automated API and Pytest testing.

## ADR-005: No Empty `packages/` Boilerplate
- **Decision:** Omit empty `packages/` workspaces in Version 1 Foundation.
- **Rationale:** Currently `apps/web` is the sole TypeScript frontend consumer. Introducing empty shared monorepo packages adds build complexity without value until a second TypeScript app exists.

## ADR-006: Python 3.12 Target for Docker/CI with `>=3.12,<3.15` Compatibility
- **Decision:** Pin Docker images and CI workflows to Python `3.12` while maintaining compatibility up to Python `3.14` (verified locally on `3.14.6`).
- **Rationale:** Ensures predictable wheel availability for upcoming ML and vector packages (`scikit-learn`, `xgboost`, `torch`, `pgvector`) in CI/production while allowing local development on Windows Python 3.14.

## ADR-007: Original NBOS Visual Identity Pending Artistix Reference URL
- **Decision:** Ship an original architectural light/dark design system (`IBM Plex Sans` + `IBM Plex Mono`, 1px hairline grids, cobalt-slate accent) and keep tokens centralized in `globals.css`.
- **Rationale:** Avoids guessing an unverified external website while delivering a cohesive, non-generic product foundation ready for refinement once the Artistix URL is supplied.
