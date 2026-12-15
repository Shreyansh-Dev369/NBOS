# NBOS Security Model & Threat Mitigation

## 1. Security Architecture Summary

NBOS enforces security strictly on the FastAPI backend and database layers. Frontend visibility controls (`hasPermission`, `isModuleEnabled` in React) are strictly UX conveniences and are never relied upon for authorization.

## 2. Implemented Controls

| Control | Implementation | Verification |
|---|---|---|
| **Password Storage** | `argon2-cffi` (`time_cost=3`, `memory_cost=65536`, `parallelism=4`) + complexity enforcement (>=10 chars, letter + number) | `test_auth_and_security.py` |
| **Access Tokens** | Short-lived signed `HS256` JWTs (`15m` default) containing `sub`, `sid`, `jti`, `exp`, `type="access"` | `test_auth_and_security.py` |
| **Session & Refresh Rotation** | High-entropy opaque tokens stored SHA-256 hashed in `user_sessions`; rotated on every `/auth/refresh`; logout revokes session immediately | `test_auth_lifecycle_and_refresh_rotation` |
| **CSRF Protection** | Cookie-authenticated mutations (`POST`, `PUT`, `PATCH`, `DELETE`) verify `Origin` against `CORS_ORIGINS` AND compare `X-NBOS-CSRF` header against `nbos_csrf_token` cookie via `hmac.compare_digest` | `test_cookie_auth_enforces_csrf_token_on_mutations` |
| **Rate Limiting** | Sliding-window rate limiter on `/auth/login`, `/auth/register`, and global API routes returning `429` + `Retry-After` | `test_login_rate_limiter_blocks_excessive_attempts` |
| **Tenant Isolation** | `get_tenant_context` queries active `Membership` + `Role` + `OrganizationModule` in DB for `(user_id, org_id)`; `TenantScopedRepository` enforces `WHERE organization_id = tenant.organization_id` | `test_tenant_isolation.py` |
| **RBAC Enforcement** | `require_permission(code)` checks server-resolved role permissions; denied checks write `rbac.permission_denied` audit events; last active owner protected from demotion/suspension | `test_rbac_and_invitations.py` |
| **Module Gating** | `require_module(code)` blocks disabled module routes with `403 module_disabled` while preserving stored records | `test_module_dependencies_and_data_preservation` |
| **Security Headers** | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Request-ID` | `test_health_and_errors.py` |
| **Secret Management** | Runtime startup fails fast in `staging`/`production` if `JWT_SECRET_KEY` is default/weak, `COOKIE_SECURE=false`, or non-PostgreSQL DB is configured | `scripts/validate_env.py`, `core/config.py` |

## 3. Threat Model Notes & Current Limitations

- **Rate Limiter Storage:** Currently uses thread-safe in-process memory (`InMemoryRateLimiter`), suitable for single-instance Version 1 deployments. Multi-replica horizontal scaling must replace the store behind `check()` with Redis.
## 5. Phase 2 Object-Level & Monetary Security Controls

- **Object-Level Project Access Control:** Endpoints under `/projects/{project_id}` enforce both organization RBAC permissions (`projects.read`, `projects.write`, `projects.manage`) and project-level access (`_require_project_access`). Employees lacking `projects.manage` only see and open projects they own or belong to (`403` otherwise), and `viewer` members are rejected (`403`) on write operations even if granted `projects.write`.
- **Dashboard Data Filtering on Server:** `GET /dashboard/summary` omits module sections completely (`null` payload) whenever either the module is disabled for the tenant or the caller lacks `<module>.read`. An `employee` role receives no `finance` metrics over the network.
- **Server-Calculated Financial Integrity:** Client-supplied invoice subtotals, taxes, totals, or payment statuses are ignored/disallowed; overpayments exceeding `balance_due` and voiding paid invoices return `409 Conflict`.
- **Idempotency & Dependency Safety:** CRM lead conversion (`convert_lead`) reuses existing conversion targets on retry; ERP tracked inventory disallows negative stock balances; Task dependency graphs block cycles before persistence.

## 6. Phase 3 AI & RAG Security Architecture

See [docs/AI_SECURITY_MODEL.md](docs/AI_SECURITY_MODEL.md) for full details covering indirect prompt-injection `<untrusted_data>` isolation, SQL-level RBAC and collection filtering inside vector retrieval, SHA-256 bound human-in-the-loop approvals, replay/expiry blocking, upload magic-signature verification, private conversation ownership, and tenant token/request quotas.

## 7. Known Limitations (Honest Scope)

- **Account Verification & Password Reset Emails:** `email_verified_at` schema column and invitation token hashing are implemented, while outbound SMTP delivery requires configuring an SMTP provider in a subsequent phase.
- **Database Row-Level Security (RLS):** Isolation is enforced rigorously in Python (`get_tenant_context` + `TenantScopedRepository`) and verified by cross-tenant tests across every Phase 1 and Phase 2 module; PostgreSQL RLS policies can be layered on as defense-in-depth cleanly later.
