# NBOS — Narayana Business Operating Systems

> **One platform. Every business. Its own operating system.**  
> **Version:** `1.0.0-phase2` (Platform Foundation + Five Core Business Modules)

NBOS is a modular, multi-tenant business operating system engineered to unify CRM, ERP Core, Finance, Project Management, Task Management, and governed AI inside one cohesive architecture.

---

## Implemented Version 1 Scope

What is **implemented and verified** in this repository today:

- **Multi-Tenant Identity & Sessions:** Argon2id password hashing, short-lived signed JWT access tokens (`HS256`), opaque SHA-256-hashed rotating refresh tokens, `HttpOnly` cookies + CSRF verification (`X-NBOS-CSRF`) and Bearer header support, plus sliding-window rate limiting.
- **Server-Enforced Tenant Isolation:** Every tenant-owned route resolves organization membership, RBAC permissions, and enabled modules on the server (`get_tenant_context`, `TenantScopedRepository`), rejecting cross-tenant access and recording immutable security audit events.
- **Granular RBAC & Invitations:** Per-organization system roles (`owner`, `admin`, `manager`, `employee`), custom role creation against the canonical permission catalog, last-owner protection, token-based invitations, and object-level membership enforcement on Projects.
- **Persistent Module Registry:** Per-organization enablement for `tasks`, `erp_core`, `crm`, `finance`, `projects`, and `ai_assistant` with dependency enforcement (`crm` requires `tasks` + `erp_core`; `finance` requires `erp_core`; `projects` requires `tasks`) and non-destructive data preservation when modules are disabled.
- **Shared Task Management (`/app/tasks`, migration `0002`):** Workspace, team, personal, overdue, and completed views, List & Kanban UI, labels, comments, blocking cycle-guarded dependencies, recurrence, and cross-module creation from CRM and Projects.
- **ERP Core (`/app/erp`, migration `0003`):** Departments, SKU-tracked products and services, transactional stock adjustments/movements, canonical customers and vendors shared with CRM and Finance, and operational sales/purchase records.
- **CRM (`/app/crm`, migration `0004`):** 6-stage pipeline Kanban, leads, transactional idempotent lead conversion into canonical `ERPCustomer` + `CRMCompany` + `CRMContact`, deals, customer interactions, analytics, and shared follow-up tasks.
- **Finance (`/app/finance`, migration `0005`):** `Decimal(14,2)` ledger transactions, categories, server-computed multi-line customer invoices (`INV-0001+`), partial payments with overpayment rejection, void guard, CSV export, and `%PDF-1.4` invoice download.
- **Project Management (`/app/projects`, migration `0006`):** Object-level project member RBAC (`lead`/`contributor`/`viewer`), milestones, shared project tasks, server-derived progress percentages, comments, and activity history.
- **Role-Aware Cross-Module Dashboard (`/app` & `/dashboard/summary`):** Real database aggregates gated by both module enablement and RBAC permissions with optional date-range filters.
- **Governance & AI Foundation:** Append-only `audit_events`, permission-filtered `notifications`, honest `integration_configs`, and provider-independent AI adapter registry (`Gemini`, `OpenAI`, `Unconfigured`) plus tenant-scoped `ai_knowledge_sources` / `ai_knowledge_chunks` (`pgvector`) schemas.
- **Infrastructure & CI:** PostgreSQL 16 + `pgvector` Docker Compose configuration, Alembic migrations (`0001`–`0006`), and GitHub Actions CI covering Ruff, Mypy, PostgreSQL + `pgvector` Pytest suites, ESLint, TypeScript strict, Vitest, Next.js production build, and full-stack Playwright E2E workflows.

What is **not yet implemented** (staged for Phases 3–4):

- Full RAG document ingestion pipeline, vector similarity query endpoints, and AI tool-approval execution workflows.
- Trained and validated ML models (lead conversion, sales forecasting, anomaly detection).
- Live external OAuth/SMTP/MCP integration syncs (connectors currently show `"disconnected"` honestly until credentials and adapters are implemented).
- Statutory tax/compliance accounting & multi-warehouse WMS (NBOS ERP Core and Finance provide foundational operational tracking only).

---

## Repository Structure

```text
nbos/
├── .github/workflows/ci.yml      # Automated CI (Ruff, Mypy, Pytest + Postgres/pgvector, ESLint, Vitest, Build, Playwright)
├── apps/
│   ├── api/                      # FastAPI modular monolith (Python >=3.12)
│   │   ├── alembic/              # Database migrations (PostgreSQL + pgvector)
│   │   ├── src/nbos/             # Layered backend (api, services, domain, db, ai, schemas, core)
│   │   └── tests/                # Pytest API, RBAC, module, AI, and tenant-isolation tests
│   └── web/                      # Next.js App Router frontend (Node 24, TypeScript strict, Tailwind v4)
│       ├── e2e/                  # Playwright smoke specs
│       └── src/                  # Design tokens, shared UI primitives, app shell, pages, Vitest specs
├── docs/                         # Architecture, schema, security, design system, setup, and roadmap docs
├── infra/
│   ├── docker/                   # Backend & Frontend production Dockerfiles
│   ├── postgres/init.sql         # Enables pgvector + pgcrypto extensions
│   └── docker-compose.yml        # PostgreSQL 16 + pgvector + optional full stack profile
├── scripts/validate_env.py       # Pre-boot environment validation script
├── .env.example                  # Documented environment variable template
└── .python-version               # Target CI/production Python version (3.12)
```

---

## Quick Start

See [docs/DEVELOPMENT_SETUP.md](docs/DEVELOPMENT_SETUP.md) for complete setup, PostgreSQL + `pgvector` Docker instructions, and AI provider configuration.

### 1. Environment Configuration

```bash
cp .env.example .env
```

### 2. Start PostgreSQL + `pgvector` (Docker)

```bash
docker compose -f infra/docker-compose.yml up -d postgres
```

### 3. Run Database Migrations & Backend API

```bash
cd apps/api
python -m venv .venv
# Windows: .venv\Scripts\activate | macOS/Linux: source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
uvicorn nbos.main:app --reload --port 8000
```

### 4. Run Frontend Web App

```bash
cd apps/web
npm install
npm run dev
```

Open `http://localhost:3000`.
