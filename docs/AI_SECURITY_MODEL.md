# NBOS AI Security Model & Threat Controls

The NBOS AI layer treats all external prompts, LLM outputs, tool arguments, and uploaded document contents as **untrusted input**.

---

## 1. Threat Matrix & Implemented Defenses

| Threat Vector | Control Implemented | Enforcement Layer |
|---|---|---|
| **Indirect Prompt Injection in RAG Docs / DB Text** | System prompt instructs model to treat retrieved blocks strictly as passive data; retrieved doc chunks & DB records are wrapped inside `<untrusted_data>` XML delimiters. | `services/ai_assistant_service.py` |
| **Cross-Tenant Data / Vector Leakage** | Tenant ID resolved solely from server `TenantContext` (`get_tenant_context`); SQL joins & filters bind `organization_id` before cosine distance ranking. | `api/dependencies.py`, `services/rag_service.py` |
| **Unauthorized Document Search** | SQL predicate requires BOTH `source.required_permission` and `collection.required_permission` in `tenant.permissions` before `LIMIT top_k`. Direct `GET /ai/knowledge/{id}` rechecks both permissions (`403`). | `services/rag_service.py`, `services/ai_service.py` |
| **Unauthorized Business Data Tool Exposure** | Read-only tools recheck `module in enabled_modules` AND `<perm> in tenant.permissions`. Restricted employee chats never transmit Finance figures into the LLM prompt. | `ai/tools.py` |
| **Arbitrary SQL / URL Execution by LLM** | Model never receives DB credentials, raw SQL execution, or arbitrary outbound HTTP fetch capability. Only allowlisted Phase 2 services are invoked. | `ai/tools.py`, `services/ai_action_service.py` |
| **Unauthorized / Tampered Action Execution** | LLM can only emit `create_task`, `create_crm_followup_task`, `add_crm_interaction`, `create_project_task`, `create_draft_invoice`. Arguments validated via strict Pydantic models; payloads hashed (`payload_sha256`); human `ai.approve` required. | `services/ai_action_service.py` |
| **Approval Replay & Expired Execution** | Approve endpoint rejects non-`pending` states (`409 Conflict`), expired proposals (`expires_at <= now` -> `409`), hash mismatches (`409`), and revalidates RBAC permissions & project object access at execution time. | `services/ai_action_service.py` |
| **Private Conversation Leakage** | Conversation list, detail, and deletion filter strictly by `(organization_id, user_id)`. Same-org users receive `404` for other users' threads. | `services/ai_assistant_service.py` |
| **API Key Exposure** | Keys stay server-side in `Settings`. HTTP auth errors (`401`/`403`) sanitize messages via `http_client.py` without echoing keys. | `ai/providers/http_client.py` |
| **Malicious / Spoofed Uploads & Zip Bombs** | File magic bytes (`%PDF-`, `PK\x03\x04` + `word/document.xml`, UTF-8 non-NUL), XML DOCTYPE/ENTITY guard, decompression cap (`25 MB`), and upload cap (`10 MB`) validated before DB indexing. | `ai/ingestion.py` |
| **Token Abuse & DoS** | Per-user chat rate limit (`30/min`), daily request cap, and monthly token budget (`AITenantPolicy`) reject excess requests with `429 ai_quota_exceeded`. | `services/ai_usage_service.py`, `api/v1/ai.py` |
