# NBOS Bounded Specialist Agent Engine

## 1. Design Philosophy

NBOS does not run unrestricted autonomous loops. Every agent operates as a bounded specialist configuration (`src/nbos/services/ai_agent_service.py`) executing through the centralized AI Provider Gateway, internal Tool Registry, and Human Approval engine.

- Models **propose** actions via structured fences.
- The backend **validates, authorizes, and executes** or **stages** them.
- Read-only agents **block disallowed mutation attempts** before any proposal reaches the approval queue.

---

## 2. V1 Specialist Agents

| Agent Code | Mode | Modules | Required Permission | Purpose & Boundary |
| --- | --- | --- | --- | --- |
| `business_intelligence` | `read_only` | Any | `ai.use` | Cross-module executive KPI synthesis and grounded workspace summaries. |
| `crm_assistant` | `staged_write` | `crm` | `crm.read` | Lead/deal triage, customer briefings, follow-up task and communication draft proposals (requiring human approval). |
| `project_operations` | `staged_write` | `projects`, `tasks` | `projects.read` | Delayed project detection, milestone review, task assignment & creation proposals. |
| `finance_assistant` | `read_only` | `finance` | `finance.read` | Invoices, receivables aging, and payment summaries. Strictly read-only: any write fence proposed by the model is rejected with audit trace and zero `AIActionProposal` records created. |

---

## 3. Execution Lifecycle & Persistence

1. Caller invokes `POST /api/v1/organizations/{org_id}/ai/agents/{agent_code}/run` (`goal`, optional `collection_id`, `include_knowledge`, `model_id`, `date_from`, `date_to`).
2. `run_specialist_agent` validates caller permissions and tenant-enabled modules (`403` / `ModuleDisabledError` before invoking an LLM).
3. Tenant-isolated business context and permission-filtered RAG snippets are assembled via authorized internal services (respecting date range filters).
4. `invoke_llm_gateway` runs within explicit `max_steps` / timeout bounds and records an `AIExecutionRecord` with `agent_code` and correlation ID.
5. `AIAgentRun` persists `status` (`completed`, `awaiting_approval`, or `failed`), `steps_json`, `citations_json`, token counts, latency, and any staged `AIActionProposal` entries linked by `agent_run_id`.
6. Read history via `GET /ai/agent-runs` and `GET /ai/agent-runs/{run_id}`.
