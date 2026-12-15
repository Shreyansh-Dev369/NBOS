# NBOS Version 1 Implementation Roadmap

## Phase 0 & 1 — Foundation (Completed & Verified)

- [x] Stage A: Git initialization, directory layout, pinned Python (`>=3.12`) & Node (`24`) runtimes, `.env.example`, Docker Compose (`pgvector/pgvector:pg16`).
- [x] Stage B: FastAPI modular monolith, structured JSON logging, error envelopes, SQLAlchemy 2.0 async engine, Alembic `0001_initial_foundation` migration.
- [x] Stage C: Next.js App Router, TypeScript strict mode, Tailwind v4, NBOS design tokens, UI primitives, `AppShell`, marketing homepage, auth, onboarding, overview, module/team/role/audit/integration pages.
- [x] Stage D: Argon2id auth, rotating refresh sessions, CSRF checks, rate limiting, per-org RBAC, custom roles, invitations, append-only audit log, cross-tenant isolation test suite.
- [x] Stage E: Persistent module registry with dependency validation, non-destructive disablement, and module-gated `business_records`.
- [x] Stage F & G: Backend Pytest, Ruff, Mypy strict, Frontend ESLint, TypeScript check, Vitest, production build, GitHub Actions CI, and full documentation.

## Phase 2 — Core Business Modules (Next Stage)

1. **Task Management (Shared Backbone):** Dedicated `tasks`, `task_comments`, `task_dependencies`, recurring task scheduler, cross-module linkage (`crm`, `projects`).
2. **ERP Core:** Departments, business units, products/services catalog, customers, vendors, operational purchase/sales records, basic inventory foundation.
3. **CRM:** Leads, contacts, companies, deals, customizable pipeline stages, lead assignment/conversion, interaction timeline, follow-up reminders connected to shared Tasks.
4. **Finance:** Income/expense ledger, categories, customer invoices, billing/vendor payment tracking, date-range financial summaries, CSV/JSON report export.
5. **Project Management:** Projects, project members & project-level roles, milestones, deadlines, progress calculation driven by shared Tasks.

## Phase 3 — AI Intelligence, RAG & MCP Gateways

1. **Document Ingestion & Hybrid RAG:** Text extraction, chunking, embedding generation via `EmbeddingProvider`, PostgreSQL `pgvector` similarity search filtered strictly by `organization_id` + `required_permission`.
2. **AI Business Assistant & Controlled Workflows:** Tool proposals validated against RBAC, human-in-the-loop approval queue for sensitive mutations, complete `ai_execution_records` auditability.
3. **MCP Connectors:** Authentic OAuth/API-key adapters (Email, Calendar, WhatsApp Business, Cloud Storage) with encrypted credential storage.

## Phase 4 — Machine Learning Capabilities

- Validated Scikit-learn pipelines for lead conversion scoring, sales forecasting, and anomaly detection—strictly gated by minimum historical sample checks and explicit labeling when insufficient real tenant history exists.
