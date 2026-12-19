# NBOS V1 — SYSTEM ARCHITECTURE

**Architecture Style:** Modular Monolith (`FastAPI` + `SQLAlchemy async` + `PostgreSQL 16 / pgvector` + `Next.js 16 App Router`)  
**Migration Chain:** `0001_initial_foundation` through `0012_prompt06_ai_intelligence` (plus release hardening `0013` where required)

---

## 1. Architectural Principles

1. **Single Authoritative Source of Truth:** Shared business entities have one canonical ORM owner and primary key. Duplicate shadow copies across modules are prohibited.
2. **Modular Monolith with Explicit Service Boundaries:** Cross-module operations call domain service functions inside explicit SQLAlchemy transaction boundaries rather than hopping over internal HTTP/microservices.
3. **Server-Side Tenant & Permission Enforcement:** Every protected query filters explicitly by `organization_id` resolved from verified JWT/session + membership state (`TenantContext`). Client-supplied tenant headers/IDs never override membership authorization.
4. **Provider-Independent AI Gateway:** Business assistant, RAG, and agent execution interact with an abstract `LLMProvider` interface (`ai/gateway.py`, `ai/providers/`) so unconfigured environments fail safely and transparently without mock completions.
5. **Fail-Closed AI Automation:** Read and write tools are separated (`ai/tool_registry.py`); state-mutating agent actions require signed/canonicalized human approvals bound to exact payload digests and cannot bypass RBAC.

---

## 2. Three-Layer System Structure

```mermaid
flowchart TB
    Web["Next.js 16 Frontend (apps/web)<br/>Marketing • Auth/Onboarding • AppShell • Module Workspaces • AI Console"]
    API["FastAPI v1 Router Layer (apps/api/src/nbos/api/v1)<br/>JWT/Cookie Auth • CSRF • Rate Limit • Correlation IDs"]

    subgraph Platform["Platform Foundation"]
        Identity["Identity & Sessions<br/>Users, Refresh Sessions, Revocation"]
        Orgs["Organizations & RBAC<br/>37 PermissionSpecs, Roles, Members, Invitations"]
        Shell["Platform UX Services<br/>Module Activation, Audit Logs, Notifications, Global Search, Dashboard"]
    end

    subgraph Business["Business Modules"]
        CRM["CRM<br/>Leads, Contacts, Companies, Deals, Activities"]
        ERP["ERP Core<br/>Canonical ERPCustomer, Products/Services, Operational Sales"]
        Finance["Finance<br/>Decimal Invoices, Line Items, Tax/Discounts, Payments, Receivables"]
        Projects["Projects<br/>Projects, Memberships, Progress, Milestones"]
        Tasks["Tasks<br/>Tasks, Assignments, Priorities, Due Dates, Subtasks, Dependencies"]
    end

    subgraph Intelligence["Intelligence & Automation Layer"]
        Gateway["AI Provider Gateway<br/>Gemini / OpenAI / Unconfigured Provider + Usage Metering"]
        RAG["RAG Pipeline<br/>Knowledge Collections, Sources, Chunks, pgvector Embeddings"]
        Agents["Controlled AI Agents<br/>Tool Registry, Risk Classification, Payload-Bound Approvals"]
        MCP["MCP Foundation<br/>Server Registration, SSRF Guard, Allowlisted Tool Discovery/Invocation"]
        Workflows["Workflow Automation<br/>Event Dispatcher, Trigger Evaluation, Execution History"]
    end

    DB[("PostgreSQL 16 + pgvector<br/>Strict organization_id Scoping • Alembic 0001..head")]

    Web -->|"HTTPS / JSON + Cookies + CSRF"| API
    API --> Platform
    API --> Business
    API --> Intelligence
    Business -->|"Service Calls / Domain Events"| Platform
    Business -->|"Event Hooks"| Workflows
    Intelligence -->|"Authorized Read/Write Tools"| Business
    Platform --> DB
    Business --> DB
    Intelligence --> DB
```

---

## 3. Canonical Entities & Cross-Module Flows

| Canonical Entity | Authoritative Module | Referenced By | Lifecycle / Boundary Rule |
| --- | --- | --- | --- |
| `Organization`, `User`, `OrganizationMember`, `Role` | Platform Foundation | All modules & AI layer | Membership + role permissions resolve server-side via `TenantContext` on every request. |
| `ERPCustomer` | ERP Core | CRM (`CRMLead.converted_customer_id`, deals), Finance (`Invoice.customer_id`), Projects | Lead conversion creates/links one canonical `ERPCustomer` idempotently; CRM maintains lead/deal history while ERP owns customer master data. |
| `Project` & `ProjectMember` | Projects | CRM (`CRMDeal` -> won deal project initiation), Tasks (`Task.project_id`) | Deal-to-project creation records canonical deal reference and prevents duplicate project creation on retry. |
| `Task` | Tasks | Projects, CRM (follow-up/workflow tasks), Notifications, Workflows | Status, priority, due date, assignment/reassignment, and project completion metrics flow through `task_service`. |
| `Invoice` & `Payment` | Finance | ERP (`ERPCustomer`, `Product`), Executive Dashboard, Global Search | Financial arithmetic uses `Decimal` exclusively; invoice finalization, payment recording, outstanding balance updates, and idempotency execute transactionally. |
| `AIKnowledgeSource` / `Chunk` | Intelligence (RAG) | AI Assistant, Agents | Documents, chunks, and `vector` embeddings carry `organization_id`, `module_code`, and `required_permission` metadata enforced prior to synthesis. |
| `AIActionProposal` & `AuditLog` | Intelligence / Platform | Assistant, Workflows, Admin Console | Sensitive writes pause in `pending` state bound to canonical argument payload; single-use execution transitions status atomically and writes immutable `AuditLog`. |

---

## 4. Security, Transaction & Error Contracts

- **Authentication & CSRF:** Short-lived bearer JWT access tokens + rotated refresh tokens with replay detection (`UserSession` tracking). Cookie-based `/auth/refresh` validates origin policy and double-submit `X-NBOS-CSRF` token matching.
- **Tenant Isolation:** Routes resolve `TenantContext` from URL `organization_id` + authenticated user's active membership. Unauthenticated requests return `401`; unauthorized module/permission/cross-tenant probes return `403`/`404` consistently without leaking cross-tenant state.
- **Transactions & Concurrency:** Services mutate relational records within explicit `AsyncSession` transactions. Nested/savepoint-wrapped workflow actions avoid prematurely committing caller transactions, and stateful transitions (e.g., approval execution, lead conversion, deal-to-project creation) guard against concurrent double execution.
- **Error Envelope & Observability:** Domain exceptions (`nbos.core.errors`) serialize to deterministic JSON error envelopes carrying `X-Correlation-ID` headers matching structured backend logs (`core/logging.py`). Health endpoints (`/health`, `/api/v1/health`) verify database connectivity cleanly for orchestrators.
