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
- `.github/workflows/ci.yml`: Runs static checks, Alembic migrations (`0001`–`0008`), real PostgreSQL + `pgvector` tests, Vitest, Next.js build, and Playwright end-to-end tests.

---

## 5. Phase 3 AI Business Intelligence Layer

See [docs/AI_ARCHITECTURE.md](docs/AI_ARCHITECTURE.md), [docs/RAG_PIPELINE.md](docs/RAG_PIPELINE.md), and [docs/AI_TOOL_EXECUTION.md](docs/AI_TOOL_EXECUTION.md) for detailed boundaries covering provider adapters (`ai/providers/`), ingestion (`ai/ingestion.py`), `pgvector` semantic search (`services/rag_service.py`), bounded business tools (`ai/tools.py`), SSE assistant chat (`services/ai_assistant_service.py`), SHA-256 bound action approvals (`services/ai_action_service.py`), and usage quotas (`services/ai_usage_service.py`).

---

## 4. Phase 2 Module Architecture & Cross-Module Boundaries

Phase 2 extends the modular monolith cleanly under `apps/api/src/nbos/`:

- **Shared Task Backbone (`api/v1/tasks.py`, `services/task_service.py`):** Exposes both HTTP task endpoints and transactional internal helper `create_task_internal(...)` reused by CRM follow-ups and Project tasks without duplicating task tables.
- **Canonical Counterparty Layer (`api/v1/erp.py`, `services/erp_service.py`):** Owns `erp_customers`, `erp_vendors`, `erp_products`, inventory movements, and `find_or_create_customer_internal(...)` reused during CRM lead conversion.
- **Sales Pipeline (`api/v1/crm.py`, `services/crm_service.py`):** Orchestrates pipelines, deals, leads, interactions, and idempotent transactional lead conversion.
- **Monetary Ledger & Invoicing (`api/v1/finance.py`, `services/finance_service.py`):** Uses `Decimal(14,2)` arithmetic exclusively (`ROUND_HALF_UP`), server-side totals, overpayment rejection, CSV export, and deterministic pure-Python PDF generation (`render_invoice_pdf_bytes`).
- **Object-Level Project Delivery (`api/v1/projects.py`, `services/project_service.py`):** Enforces project membership + `viewer` write guard in `_require_project_access` and derives progress dynamically from linked `tasks` and `project_milestones`.
- **Cross-Module Dashboard (`api/v1/dashboard.py`, `services/dashboard_service.py`):** Aggregates `TaskSummaryCounts`, `ERPOverviewSummary`, `CRMAnalyticsSummary`, `FinanceSummaryRead`, and `ProjectDashboardSummary` gated per module enablement and caller RBAC permissions.
