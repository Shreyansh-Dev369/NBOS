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

## 3. Phase 2 Business Module Tables (Migrations `0002`–`0006`)

All Phase 2 business tables carry `organization_id` (`ForeignKey("organizations.id", ondelete="CASCADE")`, indexed) and use strict database constraints:

### Migration `0002_task_management` (Shared Tasks)
- `tasks` — Core shared tasks (`status`: `todo|in_progress|in_review|completed|cancelled`; `priority`: `low|medium|high|urgent`; `source_module`, `source_entity_type`, `source_entity_id`, `recurrence_rule`, plus `0006` FK columns `project_id -> projects.id` & `milestone_id -> project_milestones.id`).
- `task_labels` & `task_label_links` — Tenant-scoped task categorization (`uq_task_label_org_name`).
- `task_comments` & `task_activities` — Chronological comments and immutable task timeline records.
- `task_dependencies` — Blocking relationships (`uq_task_dependency_pair`, cycle-guarded in service layer).

### Migration `0003_erp_core` (ERP Operational Foundation)
- `erp_departments` — Org departments (`uq_erp_department_org_code`).
- `erp_products` — Catalog items (`item_type`: `product|service`, `Numeric(14,2)` unit price, `track_inventory`, `Numeric(14,3)` stock quantity, `uq_erp_product_org_sku`).
- `erp_inventory_movements` — Atomic stock adjustment log (`purchase_in`, `sale_out`, `manual_in`, `manual_out`).
- `erp_customers` & `erp_vendors` — Canonical counterparties referenced by CRM and Finance (`uq_erp_customer_org_code`, `uq_erp_vendor_org_code`).
- `erp_sales_records` & `erp_purchase_records` — Operational sales and purchases (`Numeric(14,2)` totals, `financial_status` decoupled from Finance ledger).

### Migration `0004_crm` (Customer Relationship Management)
- `crm_pipelines` & `crm_pipeline_stages` — Configurable sales pipelines (`is_won`, `is_lost`, `sort_order`).
- `crm_companies` & `crm_contacts` — Account and contact profiles (`crm_contacts.erp_customer_id -> erp_customers.id`).
- `crm_leads` — Lead tracking with idempotent conversion references (`converted_contact_id`, `converted_company_id`, `converted_erp_customer_id`, `converted_at`).
- `crm_deals` — Opportunities linked to pipeline stage, company, contact, and `Numeric(14,2)` value.
- `crm_interactions` — Customer notes/calls/emails/meetings across `lead|contact|company|deal`.

### Migration `0005_finance` (Operational Finance)
- `finance_categories` — Income and expense classification categories (`uq_finance_category_org_kind_name`).
- `finance_invoices` & `finance_invoice_items` — Sequential `INV-XXXX` invoices (`Numeric(14,2)` subtotals/tax/discount/total/paid/balance_due) referencing `erp_customers.id` (`ON DELETE RESTRICT`) and optional `erp_sales_records.id`.
- `finance_payments` — Invoice payment receipts (`Numeric(14,2)`).
- `finance_transactions` — Income/expense ledger entries referencing optional category, customer, vendor (`ON DELETE RESTRICT`), or invoice (`ON DELETE SET NULL`).

### Migration `0006_projects` (Project Management)
- `projects` — Workspace projects (`uq_project_org_code`) optionally linked to `erp_customers.id` (`ON DELETE SET NULL`).
- `project_members` — Object-level membership and role (`lead|contributor|viewer`, `uq_project_member_user`).
- `project_milestones` — Project deliverables (`status`: `open|completed`).
- `project_comments` & `project_activities` — Discussion and audit timeline entries; shared tasks link via `tasks.project_id` and `tasks.milestone_id`.

---

### Migration `0007_ai_rag_and_assistant` (RAG Knowledge & Conversations)
- `ai_knowledge_collections` — Permission-gated document collections (`uq_ai_collection_org_name`, `required_permission`).
- `ai_knowledge_sources` extensions — `collection_id`, `filename`, `mime_type`, `file_size_bytes`, `content_sha256`, `extracted_text`, `version`, `error_message`, `embedding_provider`, `embedding_model`, `embedding_dim`, `indexed_at`.
- `ai_knowledge_chunks` extensions — Alters `embedding` column on PostgreSQL to unconstrained `VECTOR` (`VectorCompat(None)`) supporting any embedding dimensionality (`768`, `1536`, `3072`, etc.), plus `heading`, `page_number`, `token_estimate`, `embedding_provider`, `embedding_model`, `embedding_dim`.
- `ai_conversations` & `ai_messages` — Private per-user conversations (`ix_ai_conv_org_user`) and assistant messages with `citations_json`, `tool_calls_json`, `proposed_action_ids_json`, token counts, and latency.

### Migration `0008_ai_actions_and_usage` (Controlled Actions & Usage Quotas)
- `ai_action_proposals` — Allowlisted mutation proposals (`status`: `pending|approved_executed|rejected|expired|failed`, canonical `payload_sha256`, unique `(organization_id, idempotency_key)`, `expires_at`, `execution_result_json`).
- `ai_tenant_policies` — Per-organization daily request limit and monthly token budget (`uq_ai_policy_org`).
- `ai_execution_records` extensions — `request_type`, `input_tokens`, `output_tokens`, `total_tokens`, `estimated_cost_usd` (`Numeric(12,6)`), and `error_code`.

---

## 5. Dialect Note for Isolated Unit Tests

On PostgreSQL, `JSONBCompat` compiles to `JSONB` and `VectorCompat(None)` compiles to unconstrained PostgreSQL `VECTOR` (previously `Vector(1536)` in `0001`). In isolated offline SQLite tests, they map to `JSON` strictly for schema creation compatibility; native `pgvector` distance operators (`<=>`) and Alembic migrations require PostgreSQL 16 + `pgvector`.
