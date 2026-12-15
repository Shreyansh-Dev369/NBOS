# NBOS Database Schema

**Engine:** PostgreSQL 16 + `pgvector` (`Vector(1536)`)  
**ORM & Migrations:** SQLAlchemy 2.0 Async + Alembic (`apps/api/alembic/versions/0001_initial_foundation.py`)

## 1. Entity Groups

### Identity, Sessions & Multi-Tenancy (`db/models/identity.py`)

| Table | Purpose | Key Constraints & Indexes |
|---|---|---|
| `users` | Global user accounts with Argon2id `password_hash` | `email` unique index |
| `user_sessions` | Refresh-token sessions + active organization pointer | `refresh_token_hash` unique; FK `user_id -> users.id (CASCADE)` |
| `organizations` | Tenant organizations (name, slug, industry, timezone, currency) | `slug` unique index |
| `permissions` | Canonical static permission catalog | `code` unique index |
| `roles` | System (`is_system=true`) and custom roles **strictly scoped to `organization_id`** | Unique `(organization_id, slug)`; FK `organization_id -> organizations.id (CASCADE)` |
| `role_permissions` | Many-to-many role-to-permission join | Composite PK `(role_id, permission_id)` |
| `memberships` | Connects `users` to `organizations` with `role_id` and `status` | Unique `(organization_id, user_id)`; composite index `(user_id, organization_id)` |
| `invitations` | Pending/accepted/expired org invitations storing SHA-256 `token_hash` | `token_hash` unique; index `(organization_id, email)` |

### Platform, Modules, Governance & Shared Entities (`db/models/platform.py`)

| Table | Purpose | Key Constraints & Indexes |
|---|---|---|
| `modules` | Canonical module catalog (`code`, `depends_on`, `default_enabled`) | PK `code` |
| `organization_modules` | Per-tenant module enablement & JSON config | Unique `(organization_id, module_code)` |
| `audit_events` | Immutable security & operational history (`actor`, `action`, `outcome`, `request_id`) | Index `(organization_id, created_at)` |
| `notifications` | Tenant-isolated, recipient-scoped notifications with `required_permission` | Index `(organization_id, recipient_user_id)` |
| `business_records` | Tenant-owned foundational operational entity gated by `module_code` | Index `(organization_id, module_code)` |

### Integrations & AI Foundations (`db/models/integrations_ai.py`)

| Table | Purpose | Key Constraints & Indexes |
|---|---|---|
| `integration_configs` | Per-tenant external/MCP connector state (`disconnected` by default; no plaintext secrets) | Unique `(organization_id, provider_code)` |
| `ai_knowledge_sources` | Tenant-isolated RAG source registry with `required_permission` metadata | Index `(organization_id, status)` |
| `ai_knowledge_chunks` | Document text chunks + `Vector(1536)` embedding column (`pgvector`) | Index `(organization_id, source_id)` |
| `ai_execution_records` | Auditable record of AI provider calls, latency, status, and approval state | Index `(organization_id, created_at)` |

## 2. Tenant Ownership Strategy

Every tenant-owned table carries a non-null `organization_id` foreign key (`ON DELETE CASCADE`) except `audit_events.organization_id`, which is nullable strictly to record pre-organization authentication events and rejected cross-tenant probes without violating foreign keys.

All repository reads and mutations in `TenantScopedRepository` require a server-verified `TenantContext` and enforce `.where(model.organization_id == tenant.organization_id)`.

## 3. Dialect Note for Isolated Unit Tests

On PostgreSQL, `JSONBCompat` compiles to `JSONB` and `VectorCompat(1536)` compiles to `pgvector.sqlalchemy.Vector(1536)`. In isolated offline SQLite tests, they map to `JSON` strictly for schema creation compatibility; vector similarity queries and Alembic migrations require PostgreSQL + `pgvector`.
