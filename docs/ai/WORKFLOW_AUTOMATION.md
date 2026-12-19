# NBOS Workflow Automation Engine

## 1. Architecture

The NBOS Workflow Engine (`src/nbos/services/workflow_service.py`) links verified internal business domain events to validated, structured automations without adding external queue brokers or executing model-generated code.

Key properties:
- **Tenant Isolation**: Every `AIWorkflowDefinition` and `AIWorkflowRun` is scoped by `organization_id`.
- **Savepoint & Recursion Safety**: Action execution uses SQLAlchemy savepoints (`begin_nested()`) so domain operations remain durable even if a workflow action errors, and a `contextvars.ContextVar` recursion depth guard (`_nbos_wf_depth`) prevents infinite event cascades.
- **Idempotency**: Dispatches enforce `(workflow_id, event_type, event_id)` uniqueness via `AIWorkflowRun`, preventing duplicate execution on retries or repeated dispatches.

---

## 2. Verified Internal Event Triggers

Hooks in `crm_service.py`, `finance_service.py`, `project_service.py`, and `task_service.py` emit events for:

1. `lead.created`
2. `deal.won`
3. `invoice.created`
4. `invoice.overdue`
5. `payment.recorded`
6. `project.created`
7. `project.delayed`
8. `task.assigned`
9. `task.overdue`
10. `milestone.completed`

---

## 3. Condition Operators & Safe Actions

### Supported Condition Operators
`eq`, `neq`, `contains`, `in`, `gt`, `gte`, `lt`, `lte` evaluated over dot-path payload fields (`_resolve_field`).

### Supported Bounded Actions
- `create_task` (supports `{{field}}` payload templating)
- `assign_task`
- `create_notification` (idempotent in-app notifications via `create_notification_if_absent` / `notify_users_with_permission`)
- `generate_summary` (uses LLM Gateway when configured, honest deterministic fallback otherwise)
- `prepare_draft` (`external_send: False` — never transmits outbound communications)
- `request_approval` (stages a payload-hashed `AIActionProposal` with `workflow_run_id`)

---

## 4. AI-Assisted Workflow Drafting

`POST /api/v1/organizations/{org_id}/ai/workflows/suggest` translates natural-language automation goals into validated `AIWorkflowCreate` JSON (strictly never executable code). When no LLM provider is configured, it returns `used_llm: false`, `provider_status: "unconfigured"`, and a transparent keyword-matched structured template for review before enabling.
