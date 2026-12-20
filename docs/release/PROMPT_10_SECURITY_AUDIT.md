# NBOS Version 2 — Security Audit Report

**Audit Date:** 2026-12-20  
**Scope:** NBOS V1 + V2 modular monolith (`apps/api`, `apps/web`, PostgreSQL 16 + `pgvector`)  
**Open Critical/High Defects:** `0`

---

## 1. Authentication, Session & Perimeter Controls

- **Retained V1 Controls:** Argon2id password hashing, HS256 JWT access tokens (`15m`), rotating refresh tokens (`14d`), `HttpOnly` + `SameSite=Lax` cookies, CSRF double-submit header (`X-NBOS-CSRF`), strict CORS origins, and startup refusal of dev JWT secret in `staging`/`production` (`config.py:validate_runtime_security`).
- **Live Rate Limiting Verified:** During rapid browser probing across 19 full-page reloads on `127.0.0.1` immediately after Playwright E2E, `rate_limit_api_per_minute = 120` triggered HTTP `429 Too Many Requests` cleanly (confirming active abuse protection).

---

## 2. Granular RBAC & Module Gating

- **Catalog Expanded:** `75` canonical permissions across `15` modules (`6` V1 + `9` V2).
- **Combined Guard:** Every V2 endpoint uses `require_module_and_permission(module_code, permission_code)` which enforces both tenant module enablement and caller permission, emitting denial audit events on unauthorized access.
- **Least-Privilege System Roles:**
  - `owner`: all `75` permissions.
  - `admin`: excludes `org.update`.
  - `manager`: non-sensitive V2 operations; strictly **excludes** `payroll.read`/`payroll.write`/`payroll.approve` and `hr.employees.sensitive.read`.
  - `employee`: self-service attendance, leave, directory, and `payroll.payslips.self_read` only.
- **14 Configurable Role Templates:** Exposed via `GET /api/v1/role-templates` and instantiated as editable org roles via `POST /api/v1/organizations/{org_id}/roles/from-template`. Verified `business-analyst` omits `payroll.read` and `hr.employees.sensitive.read`.

---

## 3. Sensitive Data & Anti-Leakage Controls

| Risk Surface | Control Implemented | Verified Evidence |
|---|---|---|
| **HR PII** (`personal_email`, `personal_phone`, `date_of_birth`, `home_address`, `national_id_masked`, `emergency_contact_*`, `notes`) | Redacted unless caller holds `hr.employees.sensitive.read` or authorized self-access (`can_view_sensitive_employee`). | PG16 test: employee caller receives `sensitive_fields_visible: false`, `national_id_masked: null`, `personal_phone: null`. |
| **Payroll & Compensation** | Separate `payroll.*` permissions; zero `payroll.*` in `manager`/`employee`; `payroll.payslips.self_read` restricted strictly to caller's linked employee. | PG16 test: worker receives `403` on `/payroll/runs` and `403` on colleague's `?employee_id=...` payslip query. |
| **Audit Log Redaction** | `_SENSITIVE_META_KEYS` in `audit_service.py` recursively strips `salary`, `base_salary`, `gross_pay`, `net_pay`, `total_gross`, `total_net`, `total_deductions`, `compensation`, `bank_account`, `routing_number`, `iban`, `ssn`, `national_id`, `tax_id`, `pan_number`, `personal_email`, `personal_phone`, `date_of_birth`, `home_address`, `emergency_contact` (plus V1 auth/secret keys). | PG16 test inspects all `payroll.%` `AuditEvent.metadata_json` rows: `"5000"`, `"3000"`, and `"4242"` absent. |
| **Helpdesk Internal Notes** | `is_internal=True` notes require `helpdesk.internal_notes`; `GET /tickets/{id}/customer-view` strips internal notes and attachments even for Owners. | PG16 test: `SECRET_INTERNAL_ROOT_CAUSE` absent from `customer-view` and non-privileged ticket reads. |
| **Global Search Leakage** | `search_service.py` queries only non-sensitive directory/jobs, warehouses, PO numbers, campaigns, and ticket numbers/subjects — **never** payroll, PII, candidate private data, or internal notes. | PG16 test: searching `SECRET_INTERNAL_ROOT_CAUSE` returns `total == 0`. |
| **AI Context & Autonomous Execution** | `INTERNAL_TOOL_REGISTRY` has **zero** payroll read or write tools; `operations_analyst` is strictly `read_only` and scoped via `required_any_modules` so pure V1 tenants never see it. | `test_ai_tool_registry_blocks_autonomous_payroll_execution` & `test_specialist_agents_tool_registry_and_expanded_approvals` pass. |
| **BI Exports (CSV Formula Injection)** | `bi_service.py` gates `/bi/export` on `bi.export` + module read perms and sanitizes formula-prefix cells via `_sanitize_csv_cell()`. Unauthorized sections return `null` instead of fake zeroes. | PG16 test: owner CSV export `200`; employee lacking `bi.read` gets `403`. |
| **Document Upload / Download** | `file_storage.py` enforces extension allowlist (`.pdf`, `.txt`, `.md`, `.csv`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.doc`, `.docx`, `.xlsx`), MIME prefix allowlist, `5 MB` max size, filename sanitization, random UUID filenames, SHA-256 checksum, `Path.resolve().relative_to(root)` traversal guard, RBAC-gated streaming downloads (`Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`). | PG16 test: owner downloads confidential HR doc `200`; employee without permission gets `403`. |
| **Inventory & Purchase Approvals** | Negative stock blocked (`409`) unless `allow_negative_stock` is enabled with `inventory.override_negative`; `.with_for_update()` prevents oversell races; GRN requires `approved`/`partially_received` PO; warehouse transfers reject invalid stage skips (`409`); payroll finalization requires `approved` status (`409`). | PG16 tests: concurrent stock deduction returns `[201, 409]`; draft payroll finalize returns `409`; transfer skip returns `409`. |

---

## 4. Residual Findings & Notes

- **Playwright Failure Snapshot Hygiene:** During troubleshooting when PostgreSQL had stopped after a server restart, Playwright emitted a local `apps/web/test-results/.../error-context.md` containing the masked password field value. The entire `test-results/` directory was immediately deleted and no credentials were logged to docs or Git.
- **No Unresolved Critical/High Security Defects:** Static analysis (`ruff`, `mypy --strict`, `tsc --noEmit`, ESLint across all `apps/web` directories) and PG16 security tests pass with zero critical or high issues.
- **External Security/Ops Gates Remaining Open:** Managed cloud WAF/TLS termination, cloud secret management, and live AI provider key rotation remain tracked under `BLK-01`..`BLK-04` in [PROMPT_10_KNOWN_LIMITATIONS.md](./PROMPT_10_KNOWN_LIMITATIONS.md).
