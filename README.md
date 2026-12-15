# NBOS — Narayana Business Operating Systems

> **One platform. Every business. Its own operating system.**  
> **Version:** `1.0.0-foundation` (Phase 0–1 Core Platform & Security Foundation)

NBOS is a modular, multi-tenant business operating system engineered to unify CRM, ERP Core, Finance, Project Management, Task Management, and governed AI inside one cohesive architecture.

---

## Implemented Foundation Scope

What is **implemented and verified** in this repository today:

- **Multi-Tenant Identity & Sessions:** Argon2id password hashing, short-lived signed JWT access tokens (`HS256`), opaque SHA-256-hashed rotating refresh tokens, `HttpOnly` cookies + CSRF verification (`X-NBOS-CSRF`) and Bearer header support, plus sliding-window rate limiting.
- **Server-Enforced Tenant Isolation:** Every tenant-owned route resolves organization membership, RBAC permissions, and enabled modules on the server (`get_tenant_context`, `TenantScopedRepository`), rejecting cross-tenant access and recording immutable security audit events.
- **Granular RBAC & Invitations:** Per-organization system roles (`owner`, `admin`, `manager`, `employee`), custom role creation against the canonical permission catalog, last-owner protection, and token-based member invitations.
- **Persistent Module Registry:** Per-organization enablement for `tasks`, `erp_core`, `crm`, `finance`, `projects`, and `ai_assistant` with dependency enforcement (`crm`/`projects` require `tasks`; `finance` requires `erp_core`) and non-destructive data preservation when modules are disabled.
- **Core Operational & Governance Foundations:** Append-only `audit_events`, permission-filtered `notifications`, tenant-isolated & module-gated `business_records`, honest `integration_configs`, and provider-independent AI adapter registry (`Gemini`, `OpenAI`, `Unconfigured`) plus tenant-scoped `ai_knowledge_sources` / `ai_knowledge_chunks` (`pgvector`) schemas.
- **NBOS Design System & Application Shell (`apps/web`):** Next.js App Router + TypeScript strict mode + Tailwind CSS v4 with semantic light/dark design tokens, accessible UI primitives, architectural marketing landing page, authentication, organization onboarding, workspace overview, module configuration, module record workspace, team/invitations, custom roles, audit log, and integrations/AI readiness pages.
- **Infrastructure & CI:** PostgreSQL 16 + `pgvector` Docker Compose configuration, Alembic migrations (`0001_initial_foundation`), and GitHub Actions CI covering Python linting/typechecking/tests against real PostgreSQL + `pgvector` as well as Next.js linting/typechecking/Vitest/build/Playwright smoke checks.

What is **not yet implemented** (staged for upcoming phases):

- Dedicated domain models & workflows for the five business modules (CRM pipelines/deals, ERP products/vendors/inventory, Finance invoices/ledger summaries, Projects milestones/members, and shared cross-module Tasks).
- Full RAG document ingestion pipeline, vector similarity query endpoints, and AI tool-approval execution workflows.
- Trained and validated ML models (lead conversion, sales forecasting, anomaly detection).
- Live external OAuth/SMTP/MCP integration syncs (connectors currently show `"disconnected"` honestly until credentials and adapters are implemented).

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
