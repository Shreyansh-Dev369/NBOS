# NBOS Version 1 Implementation Roadmap

## Phase 0 & 1 — Foundation (Completed & Verified)

- [x] Stage A: Git initialization, directory layout, pinned Python (`>=3.12`) & Node (`24`) runtimes, `.env.example`, Docker Compose (`pgvector/pgvector:pg16`).
- [x] Stage B: FastAPI modular monolith, structured JSON logging, error envelopes, SQLAlchemy 2.0 async engine, Alembic `0001_initial_foundation` migration.
- [x] Stage C: Next.js App Router, TypeScript strict mode, Tailwind v4, NBOS design tokens, UI primitives, `AppShell`, marketing homepage, auth, onboarding, overview, module/team/role/audit/integration pages.
- [x] Stage D: Argon2id auth, rotating refresh sessions, CSRF checks, rate limiting, per-org RBAC, custom roles, invitations, append-only audit log, cross-tenant isolation test suite.
- [x] Stage E: Persistent module registry with dependency validation, non-destructive disablement, and module-gated `business_records`.
- [x] Stage F & G: Backend Pytest, Ruff, Mypy strict, Frontend ESLint, TypeScript check, Vitest, production build, GitHub Actions CI, and full documentation.

## Phase 2 — Core Business Modules (Complete & Verified)

1. [x] **Task Management (Shared Backbone, migration `0002`):** Dedicated `tasks`, `task_labels`, `task_comments`, `task_activities`, `task_dependencies`, recurrence rule scheduling, and cross-module linkage (`crm`, `projects`).
2. [x] **ERP Core (migration `0003`):** Departments, SKU catalog, atomic stock movements with oversell validation, canonical customers & vendors, operational purchase/sales records.
3. [x] **CRM (migration `0004`):** Leads, contacts, companies, configurable pipeline Kanban & deals, transactional idempotent lead conversion to canonical `ERPCustomer`, interaction timeline, and shared follow-up tasks.
4. [x] **Finance (migration `0005`):** `Decimal` income/expense ledger, categories, server-calculated multi-line customer invoices (`INV-XXXX`), partial payments with overpayment guard, void protection, date-range summaries, CSV export, and pure-Python `%PDF-1.4` download.
5. [x] **Project Management (migration `0006`):** Projects, object-level member roles (`lead`, `contributor`, `viewer`), milestones, deadlines, server-derived progress calculations driven by shared Tasks, and role-aware cross-module executive dashboard (`/dashboard/summary`).

## Phase 3 — AI Business Intelligence, RAG & Controlled Actions (Complete in Repo)

1. [x] **Resilient Provider & Embedding Abstraction:** Retry/timeout/error normalization, secret non-exposure, token usage accounting, flexible embedding dimension tracking.
2. [x] **Document Ingestion & Permission-Aware RAG (migration `0007`):** Upload magic-signature validation (`.pdf`, `.docx`, `.md`, `.txt`), structure-aware chunking, collections, dimensionless PostgreSQL `vector` indexing, SQL-level RBAC + collection permission filtering before cosine similarity ranking, idempotent reprocessing, and immediate deletion purging.
3. [x] **Persistent AI Business Assistant & Read-Only Tools:** Private per-user conversations, SSE streaming (`/assistant/chat/stream`), bounded CRM/ERP/Finance/Tasks/Projects/Dashboard queries, prompt-injection delimiters, and verifiable citations.
4. [x] **Approval-Gated Actions & Usage Governance (migration `0008`):** Allowlisted mutation proposals (`create_task`, `create_crm_followup_task`, `add_crm_interaction`, `create_project_task`, `create_draft_invoice`), SHA-256 payload integrity, replay/expiry enforcement, `ai.approve` gate, usage ledger, and tenant daily/monthly quotas (`/app/ai*`).
5. [ ] **MCP External Connectors (OAuth/SMTP/External APIs):** Credentialed OAuth/SMTP/MCP integration syncs (currently flagged `"disconnected"` honestly).

## Phase 4 — Machine Learning Capabilities

- Validated Scikit-learn pipelines for lead conversion scoring, sales forecasting, and anomaly detection—strictly gated by minimum historical sample checks and explicit labeling when insufficient real tenant history exists.
