# NBOS Version 1 — Prompt 09 Security & Tenant Isolation Audit

**Audit Date:** 2026-12-20  
**Scope:** All 22 Prompt 09 security domains across `apps/api/src/nbos/`, `apps/web/src/`, PostgreSQL 16 (`nbos_qa` & `nbos_test`), and live browser sessions.

---

## 1. Security Findings Ledger (Identified & Fixed vs Documented Residual)

### Critical / High Defects Found & Fixed in Prompt 09

| ID | Severity | Area | Root Cause Identified | Fix Applied | Regression Proof |
|---|---|---|---|---|---|
| **SEC-P9-01** | **High** | RBAC (`permissions.py`) | `SYSTEM_ROLE_DEFINITIONS["admin"]` excluded `org.update` incompletely and then re-added `or c == "org.update"`. | Removed `org.update` re-inclusion from `admin`; aligned `manager` description. | Verified in `permissions.py` & RBAC suite (`57/57`). |
| **SEC-P9-02** | **High** | SSRF (`ai/security.py`) | `validate_outbound_url` blocked IPv4 `169.254.169.254` even in `allow_private_loopback=True` but omitted AWS IPv6 IMDS (`fd00:ec2::254`) and NAT64 (`64:ff9b::/96`) metadata bypasses. | Added `_BLOCKED_IPV6_METADATA` (`fd00:ec2::254/128`) and `_NAT64_PREFIX` (`64:ff9b::/96` embedded IPv4 checks) across all resolution targets. | `test_prompt09_ai_rag_mcp_security_atomicity_and_audit` explicitly verifies both raise `ValidationError` even when `allow_private_loopback=True`. |
| **SEC-P9-03** | **High** | Tenant IDOR / Financial Data Leakage (`finance_service.py`, `rag_service.py`) | 1) `create_transaction` accepted any `erp_sale_id` without checking `organization_id`. 2) `sync_business_record_to_knowledge` synced Finance `total_invoiced` / `outstanding_balance` into `erp_customer` RAG chunks tagged `erp_core.read`. 3) `delete_collection` orphaned child sources tagged `ai.use`, losing the collection's stricter `finance.read`. | 1) Added org-scoped `ERPSale` check in `create_transaction`. 2) Removed Finance totals from `erp_customer` RAG snapshot. 3) Inherited stricter collection permission on orphaned child sources inside `delete_collection`. | All 3 verified in `test_prompt09_finance_idor_csv_injection_sale_locks_and_audit` & `test_prompt09_ai_rag_mcp_security_atomicity_and_audit`. |
| **SEC-P9-04** | **High** | AI Action Atomicity & Replay Binding (`ai_action_service.py`) | 1) `approve_and_execute_action` (`AIDraftCommArgs`) called `add_interaction` without `commit=False`, causing partial DB commits on downstream notification failure. 2) `idempotency_key` reuse did not check `payload_sha256` match. | 1) Added `commit=False` across all 7 inner action branches including `AIDraftCommArgs`. 2) Rejected tampered `idempotency_key` payloads with HTTP `409`. | Tested via simulated notification failure (`len(interactions) == 0` rollback) and mismatch `409` test. |

### Medium / Low Defects Found & Fixed in Prompt 09

| ID | Severity | Area | Root Cause Identified | Fix Applied | Regression Proof |
|---|---|---|---|---|---|
| **SEC-P9-05** | **Medium** | Cross-Module / Dashboard RBAC (`crm.py`, `erp.py`, `projects.py`, `tasks.py`, `dashboard_service.py`) | Follow-up task creation missed `tasks.write`; `erp/sales/{id}/create-invoice` missed `erp_core.read`; deadline sync endpoints only checked `.read`; `dashboard_service.py` `recent_activity` leaked entity events without module/object permission checks. | Enforced `tasks.write`, `erp_core.read`, `.write` on sync endpoints; filtered `recent_activity` strictly by enabled module, permission, and accessible project/task visibility. | `test_prompt09_crm_erp_projects_tasks_rbac_and_integrity` + `test_shell_search_and_profile.py`. |
| **SEC-P9-06** | **Medium** | Sensitive Data Exposure (`mcp_client.py`, `audit_service.py`, `ai_action_service.py`, `erp/products`) | MCP `structuredContent` returned raw API keys/bearer strings unmasked; `record_audit_event` stored sensitive metadata keys/values unredacted; `draft_customer_communication` logged full message `body` in audit metadata; ERP Product page showed `cost_price` check edge. | Added `_sanitize_structured_value`; added recursive `_sanitize_audit_value` (masking sensitive keys to `[REDACTED]` & secret tokens via `redact_secrets`); scrubbed draft `body` from audit metadata; omitted `cost_price` when `!canViewCost`. | `test_prompt09_release_qa.py` verifies `structuredContent` & `AuditEvent` redaction. |
| **SEC-P9-07** | **Medium** | Auth Rate Limit & Password Change (`auth.py`, `auth_service.py`) | `/auth/change-password` lacked login-tier rate limiting and allowed setting `new_password == current_password`. Failed password changes & invalid refresh attempts missed denied audit telemetry. | Applied `enforce_login_rate_limit`, rejected same password (`422`), logged `auth.password.change` (`denied`), `auth.login` disabled (`denied`), and `auth.refresh` (`denied`). | `test_prompt09_password_reuse_and_audit_auth_events` + `test_auth_and_security.py`. |
| **SEC-P9-08** | **Low** | CSV Formula Injection (`finance_service.py`) | `export_transactions_csv` wrote raw user-supplied descriptions starting with `=`, `+`, `-`, `@`, `\t`, `\r`. | Added formula neutralization prefix (`'`) on dangerous leading characters before CSV serialization. | Tested in `test_prompt09_finance_idor_csv_injection_sale_locks_and_audit`. |
| **SEC-P9-09** | **Low** | Rate Limiter Memory & Frontend Admin Guards | `InMemoryRateLimiter` never pruned expired IP buckets; `/team`, `/roles`, `/modules`, `/integrations` relied solely on API errors without `<ModuleAccessGuard>`. | Added periodic pruning in `rate_limit.py` and `<ModuleAccessGuard>` wrappers across admin routes. | Verified in `ruff`/`mypy`/Vitest/Playwright QA. |

---

## 2. 22-Point Security Verification Matrix

| # | Control Area | Result | Evidence / Notes |
|---|---|---|---|
| 1 | Authentication & sessions | **PASS** | Argon2id password verification, opaque refresh tokens (SHA-256 hashed in `user_sessions`), logout revokes session (`revoked_at`). |
| 2 | Password hashing | **PASS** | Argon2id via `argon2-cffi` + `password_needs_rehash` hook on login (`apps/api/src/nbos/core/security.py`). |
| 3 | JWT handling | **PASS** | HS256 short-lived access tokens (`15m`), minimum 32-char `JWT_SECRET_KEY` enforced in staging/production startup. |
| 4 | CSRF protection | **PASS** | Double-submit cookie (`nbos_csrf_token` + `X-NBOS-CSRF`) verified by `verify_cookie_csrf`; browser probe `POST /auth/logout` without header rejected `403`. |
| 5 | CORS | **PASS** | Explicit `cors_origins` list; `localhost` vs `127.0.0.1` cross-host cookie isolation observed cleanly (`http://127.0.0.1:3000` verified same-site). |
| 6 | Rate limiting | **PASS** | Sliding-window limiter on `/auth/login`, `/auth/register`, `/auth/change-password`, API endpoints (`test_auth_and_security.py`). **Note:** In-memory single-process limiter for V1. |
| 7 | RBAC | **PASS** | Server-side `require_permission` on routes + service checks across `37` permissions; `admin` vs `owner` `org.update` fixed. |
| 8 | Organization membership | **PASS** | Active membership + organization status verified per request in `get_current_tenant`. |
| 9 | Tenant isolation | **PASS** | Dual-tenant tests (`nbos_qa` vs `isolated-private-corp` + `test_tenant_isolation.py`); browser probe to competitor CRM returned `403`. |
| 10 | IDOR vulnerabilities | **PASS** | Cross-tenant IDs across Finance (`erp_sale_id`), CRM, ERP, Projects, Tasks, AI, MCP all return `403` / `404`. |
| 11 | SQL injection | **PASS** | SQLAlchemy 2 ORM parameterized queries throughout; pgvector binds vectors via SQLAlchemy parameter binding. |
| 12 | XSS exposure | **PASS** | React default escaping, JSON responses, CSV formula escaping (`'`), HTML tag stripper on RAG ingestion (`ai/security.py`). |
| 13 | SSRF protection | **PASS** | Scheme/port allowlist (`http`/`https`), private/loopback/CGNAT/link-local + IPv6 IMDS + NAT64 blocked; re-checked on MCP `allow_private_network` updates; Content-Type check on URL ingestion. **Note:** V1 `httpx` client uses URL validation pre-connect (documented DNS-rebinding TOCTOU limitation). |
| 14 | Sensitive data exposure | **PASS** | Cost price masked without `erp_core.view_cost`; credentials encrypted via Fernet at rest and masked in UI/audit/MCP outputs. |
| 15 | Secret management | **PASS** | `.gitignore` ignores `.env.*` (except `.env.example`); CI runs explicit secret-hygiene check; Fernet integration secrets coupled to `JWT_SECRET_KEY` (documented rotation constraint). |
| 16 | File / document controls | **PASS** | Extension & MIME whitelist, `10 MB` cap, collection/source `required_permission` enforced on download/detail/reprocess/search. |
| 17 | API validation | **PASS** | Pydantic v2 strict models across all endpoints; `.local` emails rejected `422` cleanly. |
| 18 | Error handling | **PASS** | Normalized `{ error: { code, message, request_id, details } }` envelope (`X-Request-ID`); zero stack traces surfaced in UI. |
| 19 | Audit logging | **PASS** | Append-only `audit_events` (`405` on `DELETE`); auth, CRM, ERP, Finance, Projects, Tasks, AI, MCP events verified with secret redaction. |
| 20 | Financial info access | **PASS** | Deterministic `Decimal` server accounting; `finance.read`/`finance.write` separation + `erp_customer` RAG snapshot stripped of Finance totals. |
| 21 | AI context & RAG isolation | **PASS** | SQL pre-filter enforces `required_permission in tenant.permissions` & `organization_id == tenant.organization_id`; agent run details RBAC-checked. |
| 22 | MCP tool authorization | **PASS** | Allowlisted tools only, `jsonschema` input validation (`SchemaError` caught), `is_enabled` required for discovery, output capped at `32_768` bytes (`32 KB`) + redacted. `stdio` Python `-c` restricted to `development`/`test`. |

---

## 3. Documented V1 Architectural Limitations (Non-Critical / Accepted for V1 Scope)

1. **Refresh-token theft replay telemetry:** Revoking/rejecting reused old refresh tokens returns `401` by hash mismatch (`UserSession.refresh_token_hash`), rather than maintaining a historical token family table that revokes active descendant sessions upon replay. (`NBOS_V1_SYSTEM_ARCHITECTURE.md` overclaimed full replay detection; accurately documented here.)
2. **Process-local Rate Limiter:** `InMemoryRateLimiter` operates per Uvicorn worker process (`--workers 1` recommended for strict rate guarantees until Redis-backed V2 limiter).
3. **SSRF DNS-Rebinding TOCTOU:** `validate_outbound_url` validates resolved IPs immediately prior to `httpx`/MCP requests; ultra-short-TTL DNS rebinding between validation and TCP connect requires egress firewalling in production.
4. **Fernet Secret Key Coupling:** Integration & MCP credentials derive encryption keys from `JWT_SECRET_KEY`; rotating `JWT_SECRET_KEY` requires re-saving or migrating stored encrypted credentials.
5. **SameSite Cookie Cross-Origin Topology:** Web frontend and API must share a host or parent domain with `NEXT_PUBLIC_API_BASE_URL` aligned (`127.0.0.1` with `127.0.0.1` locally, or HTTPS subdomain/reverse-proxy in staging) so Chrome stores and attaches `SameSite=Lax` cookies.
