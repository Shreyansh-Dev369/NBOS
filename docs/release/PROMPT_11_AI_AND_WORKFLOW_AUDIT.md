# NBOS Version 2.1 — AI & Workflow Engine Audit

**Date:** 2026-12-25  
**Files Audited:** `ai/tool_registry.py`, `ai/tools.py`, `ai/registry.py`, `ai/security.py`, `services/ai_agent_service.py`, `services/ai_action_service.py`, `services/rag_service.py`, `services/workflow_service.py`

---

## 1. Tool Registry & Write-Safety Audit

`INTERNAL_TOOL_REGISTRY` (`apps/api/src/nbos/ai/tool_registry.py`) was audited line-by-line:

- **Zero payroll tools:** No payroll read or write tool exists in the registry. `select_relevant_domains` in `ai/tools.py` never maps `"payroll"`.
- **All 6 V2 tools are strictly `read_only` (`requires_approval=False`):**
  - `get_hrms_summary` (`hrms`, `hr.employees.read`) — Aggregate headcount/attendance/leave/recruitment counts only; zero personal PII or salary fields.
  - `get_inventory_insights` (`inventory`, `inventory.read`) — Live SKU health, available/reserved/damaged counts, low-stock alerts.
  - `get_procurement_summary` (`procurement`, `procurement.read`) — Live supplier performance, open/delayed POs, spend.
  - `get_helpdesk_summary` (`helpdesk`, `helpdesk.read`) — Ticket counts, escalations, resolution metrics; **omits all comment bodies and internal notes**.
  - `get_marketing_summary` (`marketing`, `marketing.read`) — Campaign budgets, recorded expenses, CRM lead attribution.
  - `get_bi_executive_summary` (`bi`, `bi.read`) — Strips the `"payroll"` key from `bi_safe` before exposing BI context to AI.
- **No autonomous HR, payroll, or finance posting:** Every write tool (`create_task`, `update_task`, `create_project`, `create_project_task`, `create_crm_followup_task`, `add_crm_interaction`, `draft_customer_communication`, `create_draft_invoice`) sets `requires_approval=True`.
- **Approval integrity (`ai_action_service.py`):** Proposed actions bind payloads with SHA-256 hashes, enforce atomic claim replay protection, and expire after a 24-hour TTL.

### Honest Disclosure: Finance Aggregate Ledger Category

While individual salaries, payroll runs, deductions, bank details, and payslips are strictly excluded from all AI contexts and tools, the existing `finance` overview summary reads aggregate ledger expenses. If a finalized payroll batch has been reconciled into Finance as an expense entry, that single aggregate expense category total (not individual employee salaries or breakdowns) can appear inside Finance's aggregate expense sum.

---

## 2. RAG Permission & Citation Isolation

- Audited `services/rag_service.py` (`retrieve_authorized_chunks` and `search_rag_with_diagnostics`):
  - SQL filters enforce **both** `AIKnowledgeSource.required_permission.in_(perms)` **and** `AIKnowledgeCollection.required_permission.in_(perms)` **before** vector similarity sorting and `LIMIT`.
  - Citations can only reference authorized sources inside the caller's `organization_id`.
- Helpdesk internal investigation note exclusion verified in PG16 (`test_v2_1_bi_department_breakdown_concurrency_and_returns_cap` confirms internal note text never leaks into AI tool context).

---

## 3. Workflow Engine Safety (`workflow_service.py`)

- Recursion guard (`_wf_depth`) prevents infinite self-trigger loops.
- Idempotency key `f"{wf.id}:{event_id}"` prevents duplicate execution of the same event.
- Nested DB savepoints isolate per-workflow failures so a failing workflow does not corrupt the originating business transaction.
- `simulate_error` is blocked outside development/test environments.

---

## 4. External AI Provider Honesty (`BLK-01`)

- Local runtime runs with `LLM_PROVIDER=none` and `EMBEDDING_PROVIDER=none`.
- `UnconfiguredLLMProvider` raises honest `ProviderNotConfiguredError`; **no fake or canned model completions are returned**.
- Live AI chat completions and embedding generation remain blocked by external blocker `BLK-01` (valid provider credentials not supplied).
