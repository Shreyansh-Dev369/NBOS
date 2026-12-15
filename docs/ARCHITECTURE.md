# NBOS Architecture

## 1. Architectural Style: Layered Modular Monolith

NBOS Version 1 uses a **modular monolith** split cleanly into two deployable applications (`apps/api` and `apps/web`) backed by PostgreSQL + `pgvector`.

Why a modular monolith rather than microservices:
- Cross-module workflows (CRM lead conversion -> ERP customer -> Finance invoice -> shared Tasks) require transactional ACID integrity without distributed saga complexity.
- Tenant isolation and RBAC enforcement share one verified request pipeline.
- Operational simplicity: one database migration sequence, one backend service, predictable latency, lower cost.

## 2. Backend Layer Boundaries (`apps/api/src/nbos`)

| Layer | Directory | Responsibility |
|---|---|---|
| Entry & Middleware | `main.py`, `core/` | App factory, settings validation, structured JSON logging, rate limiting, exception handlers |
| API Routers | `api/v1/`, `api/dependencies.py` | HTTP parsing, schema serialization, cookie/CSRF handling, `TenantContext` & RBAC dependency injection |
| Application Services | `services/` | Transaction boundaries, business rules, audit logging, cross-entity coordination |
| Domain Catalogs | `domain/` | Canonical module registry (`modules.py`), dependency graph, canonical permissions (`permissions.py`) |
| Persistence | `db/` | Async SQLAlchemy engine, ORM models (`db/models/`), `TenantScopedRepository` |
| AI Adapters | `ai/` | Provider protocols (`LLMProvider`, `EmbeddingProvider`), `Gemini`, `OpenAI`, and `Unconfigured` adapters |
| Contracts | `schemas/` | Strict Pydantic v2 request/response schemas |

### Request Authorization Flow

```text
HTTP Request
  -> Request Context & Rate Limit Middleware
  -> get_current_principal (Bearer JWT or HttpOnly Cookie + CSRF verification)
  -> get_tenant_context (Queries active Membership + Role + Permissions + Enabled Modules in DB)
  -> require_module / require_permission
  -> Service Layer -> TenantScopedRepository (always filters WHERE organization_id = tenant.organization_id)
```

## 3. Frontend Architecture (`apps/web/src`)

- **Next.js App Router (`src/app/`)**: Route groups for marketing (`/`), auth (`/login`, `/register`), onboarding (`/onboarding`), and authenticated workspace (`/app/**`).
- **Session & Tenant Context (`src/lib/auth-context.tsx`)**: Holds verified `/auth/me` state, active organization selection, and UI permission/module helpers.
- **Typed API Client (`src/lib/api-client.ts`)**: Attaches `credentials: "include"`, `X-NBOS-CSRF` cookie token on mutating requests, Bearer token fallback, and single-flight refresh retry on `401`.
- **Design System (`src/components/ui/`, `src/app/globals.css`)**: Semantic tokens + accessible headless-compatible primitives + responsive `AppShell`.

## 4. Shared Infrastructure (`infra/`, `scripts/`, `.github/`)

- `infra/docker-compose.yml`: PostgreSQL 16 + `pgvector` container with persistent `nbos_pgdata` volume and health checks, plus optional `full` profile for containerized API & Web.
- `scripts/validate_env.py`: Validates runtime env contracts before start/CI.
- `.github/workflows/ci.yml`: Runs static checks, Alembic migrations, real PostgreSQL + `pgvector` tests, Vitest, Next.js build, and Playwright smoke tests.
