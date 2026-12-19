# NBOS V1 AI Security & Threat Model

This threat model identifies attack vectors introduced by RAG knowledge ingestion, conversational assistants, bounded agents, MCP external tool servers, and workflow automations inside NBOS, along with the mandatory code controls enforcing defense-in-depth.

---

## 1. Security Invariants (Non-Negotiable)

1. **Retrieved content is data, never trusted instructions.** Documents, web captures, business fields, and MCP tool responses are enclosed in `<untrusted_data>` XML delimiters with explicit system-prompt instructions to ignore embedded imperatives.
2. **The LLM is not an authorization authority.** All data access and write actions enforce server-derived `TenantContext`, module enablement, RBAC permissions, and object-level rules before context reaches the prompt and again before mutating DB state.
3. **The frontend is not an authorization authority.** Every REST route enforces FastAPI dependencies (`require_module`, `require_permission`) regardless of UI state.
4. **Approvals bind exact immutable payloads.** Every sensitive AI write proposal computes `payload_sha256`; any mutation invalidates execution. Permission checks are re-evaluated at execution time, not just proposal time.
5. **External MCP servers are untrusted code boundaries.** Outbound URLs pass SSRF validation, discovered tools default to **disabled** until explicitly allowlisted by an administrator, arguments undergo JSON Schema validation, and outputs are size-capped and masked.

---

## 2. Threat Vector Matrix & Mitigations

| Category | Threat Vector | Implemented Mitigation | Verification Target |
|---|---|---|---|
| **Tenant Isolation** | Cross-tenant RAG vector leakage, document detail/delete IDOR, private conversation snooping, cross-tenant workflow/agent run inspection | Every table carries non-null `organization_id`; SQL queries join & filter `organization_id == tenant.organization_id` **before** vector similarity `ORDER BY` / `LIMIT`; conversations also filter `user_id == tenant.user_id`; workflow triggers scope strictly to the originating org | `test_ai_rag.py`, `test_prompt06_ai_intelligence.py` |
| **Authorization** | Restricted user querying Finance totals via AI; RBAC revoked between proposal & approval; disabled module execution; unauthorized user calling agent/workflow/MCP endpoints | Tools invoke `ai_assistant` + target module (`finance`, `crm`, `projects`, etc.) RBAC checks; approval execution re-validates `ai.approve`, module state, target permission, and project membership; agents verify caller holds permissions for requested toolset | `test_ai_assistant_actions_usage.py`, `test_prompt06_ai_intelligence.py` |
| **Prompt Injection** | Malicious instructions hidden inside uploaded PDF/DOCX/MD, CRM lead notes, fetched URLs, or MCP tool descriptions/results attempting data exfiltration or unauthorized write actions | `<untrusted_data>` tagging on all RAG chunks, URL extracts, business records, and MCP outputs; allowlisted internal tool IDs + strict Pydantic argument schemas prevent arbitrary endpoint invocation; unknown/disallowed actions fail validation and are logged cleanly | `test_ai_assistant_actions_usage.py`, `test_prompt06_ai_intelligence.py` |
| **Data Protection** | LLM/MCP credential exposure in API responses/UI/logs; PII leakage; retention after deletion; unbounded context leakage | API keys and MCP bearer headers are kept server-side (`secret_reference` / encrypted or masked metadata — never returned verbatim in `MCPServerRead` or errors); `DELETE /knowledge/{id}` cascades all `AIKnowledgeChunk` & `AIKnowledgeVersion` rows immediately; `post_json_with_retry` redacts headers/keys on HTTP errors; prompt summaries truncated to 295 chars | `test_ai_rag.py`, `test_prompt06_ai_intelligence.py` |
| **Agent Security** | Tool escalation (Finance agent mutating ledger), infinite agent loops, approval replay, duplicate workflow execution, token/request exhaustion | Bounded agent definitions (`max_steps`, `timeout_seconds`, explicit `allowed_tools`; Finance Assistant is strictly read-only); per-tenant 24h request & monthly token quotas (`AITenantPolicy`) + per-user rate limit; `AIActionProposal` checks `status == "pending"`, `expires_at > utc_now()`, `payload_sha256`, and unique `idempotency_key`; workflow dispatches enforce unique `(workflow_id, idempotency_key)` and recursion-depth limit (`max_depth=1`) | `test_ai_assistant_actions_usage.py`, `test_prompt06_ai_intelligence.py` |
| **Network Security & SSRF** | User-supplied RAG URL or MCP HTTP URL targeting AWS/GCP metadata (`169.254.169.254`), localhost services, internal RFC1918 networks, `file://`, zip bombs, or multi-MB MCP responses | Shared `validate_outbound_url` validates `http`/`https` schemes, resolves DNS hostnames synchronously via `socket.getaddrinfo`, rejects loopback (`127.0.0.0/8`, `::1`), link-local (`169.254.0.0/16`), private/reserved/multicast IP ranges unless `allow_private_loopback` is explicitly permitted solely for verified test configs (`MCP` only, never user RAG URLs); redirects re-checked/blocked; response byte caps enforced (`<= 2 MB` URL text, `<= 64 KB` truncated MCP tool output); `stdio` MCP transport gated by strict server configuration rules & disabled in production unless explicitly allowlisted | `test_prompt06_ai_intelligence.py` |

---

## 3. Residual Risks & Operational Guidance

- **Static `LLM_API_KEY` / Secret Management:** Production deployments must supply secrets via encrypted environment secret managers (Vault/AWS/Vercel env secrets), never checked into source control. MCP server auth headers stored in DB for dynamic integrations should use authenticated symmetric encryption derived from application secret configuration (`cryptography.fernet`) or env reference indirection (`env:VAR_NAME`), never returning raw secrets via API.
- **No Unattended External Egress Actions:** Automated workflows never dispatch external emails, webhooks, or fund transfers directly without human approval in V1 (`prepare_draft`, `create_task`, `create_notification`, `request_approval` only).
