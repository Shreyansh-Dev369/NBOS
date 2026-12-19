# NBOS Internal AI Tool Registry

## 1. Overview

`src/nbos/ai/tool_registry.py` and `src/nbos/ai/tools.py` define a provider-independent catalog of NBOS operations discoverable via `GET /api/v1/organizations/{org_id}/ai/tools`.

Each tool entry declares:
- `tool_id` & `name`
- `description`
- `risk_level`: `read_only`, `low_risk_write`, `sensitive_write`
- `required_modules` & `required_permission`
- `requires_approval` & `idempotent`
- `input_schema` (JSON Schema)
- `allowed_for_caller` (evaluated dynamically for the authenticated user and active organization)

---

## 2. Read-Only Context & Reporting Tools

Read tools aggregate authorized data through NBOS domain services without exposing raw SQL or unrestricted table scans:

- Business dashboard summary (`get_dashboard_summary`, respecting date windows)
- CRM leads, deals, follow-ups, and customer 360 summaries
- ERP customer operational profiles and products/sales lookups
- Finance invoice overview, overdue aging, and receivables reporting (`get_receivables_report`)
- Project portfolio overview (`get_project_overview`), project health, milestones, and blocked/overdue tasks
- RAG knowledge retrieval (`retrieve_authorized_chunks`)

---

## 3. Approval-Gated Write Tools & Payload Binding

Mutations live in `src/nbos/services/ai_action_service.py` and never run autonomously:

- `create_task` (`low_risk_write`)
- `update_task` (`low_risk_write`)
- `create_project` (`low_risk_write`)
- `create_crm_lead_followup` (`low_risk_write`)
- `draft_customer_communication` (`low_risk_write` — stores draft output in execution result; never sends external emails)

### Security Guarantees
1. Every staged proposal computes a canonical SHA-256 hash (`payload_sha256`) over `action_type` and `arguments_json`.
2. Any modification to arguments invalidates the hash and causes `POST /ai/actions/{id}/approve` to return HTTP `409 Conflict`.
3. Permissions (`ai.approve` plus underlying domain write permission) and proposal expiration are re-checked at approval execution time inside a database transaction.
4. Optional `idempotency_key` prevents replay and duplicate record creation.
