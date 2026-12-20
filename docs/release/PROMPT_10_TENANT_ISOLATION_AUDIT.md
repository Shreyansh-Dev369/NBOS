# NBOS Version 2 — Tenant Isolation Audit Report

**Audit Date:** 2026-12-20  
**Database Engine Verified:** PostgreSQL `16.16` + `pgvector 1.0.0` (`121` public tables: `120` ORM tables + `alembic_version`)  
**Status:** Verified — Zero Cross-Tenant Leaks Observed

---

## 1. Structural Isolation Controls

1. **Non-Null `organization_id` Foreign Keys:** Every V2 ORM table introduced in revisions `0014_v2_hrms` through `0018_v2_marketing_helpdesk` carries an indexed, non-null `organization_id` foreign key referencing `organizations.id`.
2. **Server-Resolved Tenant Context:** `TenantContext` is resolved server-side from the authenticated session, organization membership, active role permissions, and enabled `organization_modules` — never trusted from request body payloads.
3. **Cross-Tenant Foreign Key Validation:** Service-layer operations validate referenced entity ownership (`organization_id == tenant.organization_id`) before creating links across departments, managers, employees, warehouses, locations, products, vendors, POs, campaigns, leads, customers, and tickets.
4. **Disk Storage Prefix Isolation:** `apps/api/src/nbos/services/file_storage.py` stores files exclusively under `<upload_storage_dir>/<organization_id>/<namespace>/<uuid><ext>`. Both `read_tenant_file()` and `delete_tenant_file()` require `storage_key.startswith(f"{organization_id}/")` and verify `target.resolve().relative_to(root)` to block directory traversal and cross-tenant file reads.
5. **Global Search & BI Scoping:** Every query inside `search_service.py` and `bi_service.py` filters strictly by `tenant.organization_id`, `tenant.enabled_modules`, and `tenant.permissions`.
6. **AI / Tool Registry Scoping:** Read-only V2 AI tools execute through the same tenant-scoped services and honor `tenant.organization_id`, `tenant.enabled_modules`, and `tenant.permissions`. Pure V1 workspaces do not see `operations_analyst` (`required_any_modules` gate).

---

## 2. Live Verification Evidence

- **Cross-Tenant IDOR Test (`test_v2_end_to_end_workflows_rbac_and_tenant_isolation`, PG16):**
  - Tenant A (`tenant-a-v2`) and Tenant B (`tenant-b-v2`) both created with all 15 modules enabled.
  - Tenant B attempting `GET /api/v1/organizations/{tenant_a_id}/hrms/employees/{maya_id}` returned HTTP **`403 Forbidden`**.
- **Existing V1 Tenant Isolation Regression Tests:** All V1 isolation tests across CRM, ERP, Finance, Projects, Tasks, AI/RAG, and Audit Trail executed inside the full PG16 backend regression suite (`61` passed in `task-279`, `6` passed in `task-352` after fixing `operations_analyst` scoping -> all `62/62` unique tests green).
- **Preserved Multi-Tenant QA State (`nbos_qa`):**
  - `NBOS QA Workspace` (`nbos-qa-workspace`) contains all 15 enabled modules and V1+V2 synthetic data.
  - `Isolated Private Corp` (`isolated-private-corp`) and existing local account `dev.shreyansh369@gmal.cpm` remain untouched and isolated.
