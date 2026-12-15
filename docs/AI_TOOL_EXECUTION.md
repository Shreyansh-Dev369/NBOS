# NBOS AI Business Tools & Approval-Gated Action Execution

---

## 1. Bounded Read-Only Business Data Tools (`ai/tools.py`)

When a user sends a chat question, `select_relevant_domains(...)` determines relevant business domains and invokes **targeted read-only queries** against existing Phase 2 services:

| Tool Identifier | Required Module + Permission | Underlying NBOS Service(s) |
|---|---|---|
| `get_workspace_overview` | `org.read` | `dashboard_service.get_dashboard_summary` |
| `get_crm_intelligence` | `crm` + `crm.read` | `crm_service.get_crm_analytics`, `list_leads`, `list_deals` |
| `get_erp_operations` | `erp_core` + `erp_core.read` | `erp_service.get_erp_summary`, `list_products`, `list_customers`, `list_sales` |
| `get_finance_intelligence` | `finance` + `finance.read` | `finance_service.get_finance_summary`, `list_invoices`, `list_transactions` |
| `get_tasks_intelligence` | `tasks` + `tasks.read` | `task_service.list_tasks` (`all` & `overdue`) |
| `get_projects_intelligence` | `projects` + `projects.read` | `project_service.list_projects` (object-level RBAC preserved) |
| `search_knowledge_base` | `ai_assistant` + `ai.use` | `rag_service.retrieve_authorized_chunks` |

All financial aggregates (`total_invoiced`, `cash_received`, `outstanding_balance`, `net_operating_difference`) are computed deterministically by PostgreSQL/Decimal services on the server; the LLM never computes primary accounting totals.

---

## 2. Controlled Write Actions (`services/ai_action_service.py`)

Write operations **default to disabled/unexecuted** and require explicit two-stage approval:

### Stage 1 — Proposal Creation & Integrity Binding
Allowlisted actions only:
1. `create_task` (`tasks` + `tasks.write`)
2. `create_crm_followup_task` (`crm`, `tasks` + `crm.write`)
3. `add_crm_interaction` (`crm` + `crm.write`)
4. `create_project_task` (`projects`, `tasks` + `projects.write` + object-level non-viewer membership)
5. `create_draft_invoice` (`finance`, `erp_core` + `finance.write` — strictly forces `status="draft"`)

High-impact destructive actions (invoice void/payment execution, role/permission mutations, record deletion, external emails/webhooks) are disallowed.

Each proposal validates arguments with Pydantic, assigns a `24h` expiration timestamp, and seals a canonical `payload_sha256 = sha256({organization_id, action_type, arguments})`.

### Stage 2 — Human Review (`ai.approve`) & Transactional Execution
On `POST /api/v1/organizations/{org_id}/ai/actions/{proposal_id}/approve`:
1. Verifies caller holds `ai.approve` permission.
2. Verifies `status == "pending"` (prevents duplicate replay with `409 Conflict`).
3. Verifies `expires_at > now(UTC)` (marks `"expired"` and rejects with `409` if stale).
4. Recomputes canonical `payload_sha256` and rejects if mismatched (`409`).
5. Revalidates target module enablement, caller RBAC permission, and object-level project access.
6. Executes inside a database transaction via the canonical Phase 2 service, stores `execution_result_json`, logs `AIExecutionRecord`, and writes an immutable `AuditEvent` (`ai.action.approve_execute`).
