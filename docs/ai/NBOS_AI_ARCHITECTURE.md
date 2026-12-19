# NBOS V1 AI Intelligence Layer — System Architecture

NBOS embeds AI capabilities directly inside the modular FastAPI + PostgreSQL (`pgvector`) monolith so every knowledge query, assistant turn, specialist agent run, tool execution, MCP call, and workflow automation honors server-derived `TenantContext`, module enablement, RBAC permissions, and audit logging.

---

## 1. Twelve-Layer Architecture Overview

| Layer | Module(s) (`apps/api/src/nbos/`) | Responsibility |
|---|---|---|
| **1. AI Provider Gateway** | `ai/gateway.py`, `ai/providers/*` | Unified provider execution, correlation IDs, native/fallback SSE streaming, timeouts, retries, error normalization, rate-limit hooks, secret-safe logging |
| **2. Model & Embedding Registry** | `ai/registry.py`, `db/models/integrations_ai.py` (`AIModelConfig`) | Central catalog of known LLM & embedding models, capabilities, context windows, cost status (`cost_known`), and per-tenant enable/disable toggles |
| **3. AI Context & Retrieval Engine** | `services/rag_service.py` | Tenant- & RBAC-filtered pgvector cosine search + optional hybrid keyword/FTS scoring, duplicate suppression, diagnostics, context-window budget |
| **4. RAG Knowledge Management** | `ai/ingestion.py`, `services/rag_service.py` | Collections, document versioning (`AIKnowledgeVersion`), upload signature checks, pasted text, business record snapshots, SSRF-safe URL fetch, chunking, deletion |
| **5. AI Business Assistant** | `services/ai_assistant_service.py` | Private conversations, date/module filters, structured citations, retrieved-vs-inferred clarity, insufficient-evidence honesty, proposed write actions |
| **6. Agent Execution Engine** | `services/ai_agent_service.py` | Bounded specialist agents (`business_intelligence`, `crm_assistant`, `project_operations`, `finance_assistant`), step limits, timeouts, persisted run traces |
| **7. Tool & Action Registry** | `ai/tool_registry.py`, `ai/tools.py` | Provider-independent tool catalog with Pydantic input/output schemas, permissions, risk classification, idempotency metadata |
| **8. Approval & Authorization Engine** | `services/ai_action_service.py` | Stage write actions (`create_task`, `update_task`, `create_project`, `create_project_task`, `create_crm_followup_task`, `add_crm_interaction`, `create_draft_invoice`, `draft_customer_communication`), SHA-256 payload binding, expiry, permission re-check |
| **9. MCP Client & Integration Layer** | `ai/mcp_client.py`, `services/mcp_service.py` | Official `mcp` Python SDK client (`stdio`/`streamable_http`/`sse`), SSRF firewall, server/tool allowlists, schema validation, output truncation, honest lifecycle states |
| **10. Workflow Automation Engine** | `services/workflow_service.py` | Real internal domain event dispatch (`lead.created`, `deal.won`, `invoice.*`, `payment.recorded`, `project.*`, `task.*`, `milestone.completed`), condition evaluation, retries, idempotency, AI suggestion |
| **11. AI Usage, Cost & Observability** | `services/ai_usage_service.py` | Token/request/cost ledger (`ai_execution_records`), per-user & per-feature breakdowns, daily trends, daily/monthly quota policies (`ai_tenant_policies`) |
| **12. AI Security & Audit** | `services/audit_service.py`, `core/rate_limit.py` | Append-only audit events, `<untrusted_data>` isolation, payload integrity hashes, SSRF & prompt-injection defenses |

---

## 2. System Component Diagram

```mermaid
flowchart TB
    UI["Next.js Web Shell (/app/ai, /knowledge, /agents, /actions, /workflows, /usage, /integrations)"]
    API["FastAPI Modular Monolith (/api/v1/organizations/{org_id}/ai/* & /integrations/mcp*)"]
    AUTH["TenantContext + Module Gate (ai_assistant) + RBAC Enforcement"]

    subgraph CoreAI["NBOS AI Intelligence Core"]
        GW["AI Provider Gateway + Model Registry"]
        RAG["RAG Retrieval & Versioning (pgvector + hybrid lexical)"]
        COPILOT["AI Business Assistant (Conversations & SSE)"]
        AGENTS["Controlled Agent Engine (BI, CRM, Project Ops, Finance RO)"]
        TOOLS["Internal Tool Registry + Risk Tiers"]
        APPROVE["Human Approval Queue (SHA-256 Payload Bound)"]
        MCP["MCP Client Layer (Official mcp SDK + SSRF Guard)"]
        WF["Workflow Automation Engine (Domain Event Triggers)"]
        OBS["Usage Telemetry, Quotas & Audit Ledger"]
    end

    SERVICES["Domain Services (CRM, ERP Core, Finance, Projects, Tasks, Dashboard, Notifications)"]
    PG[("PostgreSQL 16 + pgvector + JSONB")]
    EXT_LLM["External LLM / Embedding Providers (Gemini / OpenAI / None)"]
    EXT_MCP["Configured External / Local MCP Servers"]

    UI --> API --> AUTH
    AUTH --> COPILOT
    AUTH --> RAG
    AUTH --> AGENTS
    AUTH --> APPROVE
    AUTH --> MCP
    AUTH --> WF
    AUTH --> OBS

    COPILOT --> GW
    COPILOT --> RAG
    COPILOT --> TOOLS
    COPILOT --> APPROVE

    AGENTS --> GW
    AGENTS --> TOOLS
    AGENTS --> RAG
    AGENTS --> APPROVE

    TOOLS --> SERVICES
    WF --> SERVICES
    SERVICES -->|Emit Domain Events| WF
    MCP --> EXT_MCP
    GW --> EXT_LLM
    CoreAI --> PG
    SERVICES --> PG
```

---

## 3. Core Workflow Sequence Diagrams

### 3.1 Controlled Agent Execution & Human Approval Lifecycle

```mermaid
sequenceDiagram
    actor User
    participant API as FastAPI /ai/agents/{code}/run
    participant Agent as AgentService
    participant ToolReg as ToolRegistry
    participant GW as AIGateway
    participant AppQ as ApprovalQueue (AIActionProposal)
    actor Approver

    User->>API: Execute specialist agent (goal, optional context)
    API->>Agent: Verify TenantContext, ai.use, agent tool permissions
    Agent->>ToolReg: Execute permitted read tools (scoped to user RBAC)
    ToolReg-->>Agent: Verified business records + RAG chunks (<untrusted_data>)
    Agent->>GW: Propose summary + optional structured write proposal
    alt Provider Unconfigured
        GW-->>Agent: ProviderNotConfiguredError (503) — honest status stored
    else Provider Responds
        GW-->>Agent: Response + token telemetry
        Agent->>Agent: Validate proposed write action against agent allowlist & Pydantic
        Agent->>AppQ: Persist AIActionProposal (status=pending, payload_sha256, 24h TTL)
        Agent-->>User: AgentRun summary + citations + pending approval link
    end

    Approver->>API: POST /ai/actions/{id}/approve (requires ai.approve + tool permission)
    API->>AppQ: Check pending status, expiry, payload_sha256, current RBAC & module enabled
    AppQ->>ToolReg: Execute underlying domain service inside DB transaction
    AppQ-->>Approver: status=approved_executed + AuditEvent
```

### 3.2 MCP Server Discovery & Safe Tool Execution

```mermaid
sequenceDiagram
    actor Admin
    participant API as /integrations/mcp
    participant Guard as SSRF & Allowlist Validator
    participant SDK as mcp ClientSession
    participant Server as Remote / Local MCP Server

    Admin->>API: Configure MCP server (name, transport, url/command, auth_ref)
    API->>Guard: Validate scheme, block private/metadata IPs (unless explicit allowlist), secret separation
    Admin->>API: POST /integrations/mcp/{id}/discover
    API->>SDK: Connect with timeout (stdio / streamable_http / sse) -> initialize()
    SDK->>Server: MCP initialize + tools/list
    Server-->>SDK: Capabilities + tool definitions + inputSchema
    SDK-->>API: Persist MCPTool entries (disabled by default until admin enables)
    Admin->>API: Enable specific tool & assign required NBOS permission
    Admin->>API: POST /integrations/mcp/{id}/tools/{tool}/execute
    API->>Guard: Check server enabled, tool enabled, JSON Schema args, NBOS RBAC permission
    SDK->>Server: call_tool(name, arguments) with output size limit & secret redaction
    Server-->>API: Result wrapped in <untrusted_data> + AuditEvent + AIExecutionRecord
```

### 3.3 Internal Business Event Workflow Trigger

```mermaid
sequenceDiagram
    actor Operator
    participant DomainSvc as Domain Service (CRM/Finance/Projects/Tasks)
    participant Bus as WorkflowService.dispatch_event
    participant Rules as Matching WorkflowDefinitions
    participant Actions as Controlled Workflow Actions

    Operator->>DomainSvc: Complete action (e.g., Mark CRM Deal Won, Task Assigned)
    DomainSvc->>Bus: dispatch_event(event_type, organization_id, payload, event_id)
    Bus->>Rules: Query active workflows matching event_type & organization_id
    Rules->>Rules: Check idempotency_key (workflow_id:event_id) & evaluate structured conditions
    Rules->>Actions: Execute safe action (create_task, notify, draft summary/message, approval proposal)
    Actions-->>Bus: Record AIWorkflowRun (succeeded / failed + retry count) + AuditEvent
```

---

## 4. Failure Handling, Observability & Deployment Requirements

- **Honest Unconfigured Behavior:** Missing LLM/Embedding keys never produce fabricated completions, vectors, or costs. Endpoints return structured `503 provider_not_configured` (or `chunked_unembedded` during ingestion), and models without public tariff entries mark `cost_known = false`.
- **Transactional Boundaries & Idempotency:** Approvals (`idempotency_key` + `payload_sha256`), workflow runs (`(workflow_id, event_id)`), knowledge reprocessing, and agent runs record explicit error states cleanly inside DB transactions without swallowing failures silently.
- **Deployment Requirements:** Production requires PostgreSQL 16 with `pgvector` extension enabled (`CREATE EXTENSION IF NOT EXISTS vector`), valid server-side `LLM_API_KEY` / `EMBEDDING_API_KEY` (when enabling live inference), and outbound egress rules compatible with allowed MCP endpoints.
