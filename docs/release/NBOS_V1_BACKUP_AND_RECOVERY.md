# NBOS V1 — BACKUP, RECOVERY & OPERATIONAL SAFETY RUNBOOK

**Last Updated:** 2026-12-19  
**Backup Gate Verdict:** **PARTIAL** (Local logical `pg_dump` / `pg_restore` against PostgreSQL `16.16` + `pgvector 1.0.0` verified; managed cloud PITR/snapshot verification pending staging DB provisioning)

---

## 1. Local PostgreSQL 16 Backup & Restore Verification (Observed)

Tested logical backup and clean database restoration on `PostgreSQL 16.16` + `pgvector 1.0.0`:

```powershell
$pgbin = "D:\pg16_nbos\pgsql\bin"
& "$pgbin\pg_dump.exe" -h 127.0.0.1 -p 5432 -U postgres -F c -f nbos_test_backup.dump nbos_test
& "$pgbin\createdb.exe" -h 127.0.0.1 -p 5432 -U postgres -O nbos nbos_restore_test
& "$pgbin\pg_restore.exe" -h 127.0.0.1 -p 5432 -U postgres -d nbos_restore_test --no-owner --role=nbos nbos_test_backup.dump
```

**Observed Evidence:**
- Compressed custom archive (`-F c`) size: `1,207,574` bytes
- `pg_restore` exit code: `0` (including `vector 1.0.0` extension, all 60 tables, `alembic_version`, indexes, and row data)
- Exact post-restore parity vs source `nbos_test`: `13` organizations, `18` users, `65` CRM leads, `34` invoices, `59` tasks, `200` `pgvector` embeddings (`1536d`), `alembic_head = 0013_v1_release_hardening`
- Post-restore `pgvector` `<=>` cosine top-3 query returned `3` matching rows without re-creating extensions manually.

---

## 2. Production Managed Database Backup & Recovery Requirements

Neither Neon nor Supabase is currently provisioned in staging/production, so provider-managed automated backups and Point-in-Time Recovery (PITR) are **not yet active or tested against a remote cloud tenant**. Before production cutover, provision PostgreSQL 16 + `pgvector` on an approved managed provider:

| Provider | Backup / WAL Mechanism | Retention Window | Restore / `pgvector` Behavior | Minimum Staging / Prod Plan Requirement |
| --- | --- | --- | --- | --- |
| **Neon Postgres** | Continuous WAL + page-server storage history | Free: up to 6h; Launch/Scale paid tiers: 7–30+ days | Instant branch restore to timestamp/LSN; auto-creates `{branch}_old_{timestamp}` rollback branch; preserves `pgvector` rows and HNSW indexes (scale compute if rebuilding heavy HNSW) | Launch/Scale paid tier (at least 7-day history window) |
| **Supabase Postgres** | Daily scheduled backups + WAL-G continuous WAL archiving (PITR add-on) | Free: none; Pro: 7d daily; Team: 14d; Enterprise: 30d; PITR customizable >=7d (~2 min RPO) | Restores exact-second state across all PostgreSQL tables including `vector` columns; heavy HNSW/IVFFlat indexes replay/rebuild during WAL recovery (requires Small+ compute) | Pro plan + PITR add-on (Small+ compute) |

### Required Automated Schedule (Production Baseline)
- **Frequency:** Continuous WAL archiving (PITR, <= 5 minute RPO) + daily automated logical `pg_dump -F c` verification export.
- **Retention:** Minimum **7 days** PITR history + **30 days** daily encrypted snapshots stored outside primary compute region/project.
- **Restore Drill:** Monthly automated restore to an isolated scratch database/branch verifying `alembic current`, table counts, and a sample `pgvector` `<=>` query.

---

## 3. Migration Recovery Procedure

1. **Before running `alembic upgrade head` in staging/production:**
   - Capture an instant provider snapshot / Neon pre-migration branch or `pg_dump -F c` archive.
   - Verify current head with `alembic current`.
2. **If a migration fails mid-deploy:**
   - Do not point live web traffic at the partially migrated schema; keep previous backend revision serving or enter maintenance mode.
   - Because NBOS migrations run with PostgreSQL transactional DDL, review `alembic current`; if a post-upgrade behavioral regression appears, restore from the pre-migration snapshot/branch first for data safety, or run `alembic downgrade <target_rev>` only if no destructive `DROP` ran.

---

## 4. Deployment Rollback Procedure

- **Frontend (Vercel / Docker):** Instant rollback to previous immutable Vercel deployment (`vercel rollback <deployment-url>`) or prior OCI image tag (`nbos-web:<sha>`). Note: verify `NEXT_PUBLIC_*` compatibility with backend API version.
- **Backend (Vercel Python / Docker):** Revert deployment/image tag to prior release while maintaining forward-compatible schema or restoring matched DB snapshot if schema changed destructively.

---

## 5. Secret Rotation

1. **`JWT_SECRET_KEY`:** Dual-window rollout or scheduled maintenance window (rotating immediately invalidates existing access/refresh JWT signatures; users re-authenticate cleanly). Wait: never deploy with `"dev-only"` strings (`validate_runtime_security()` & `validate_env.py` block boot).
2. **`LLM_API_KEY` & `EMBEDDING_API_KEY`:** Stored server-side only (Vercel / Docker / Secrets Manager). Replace secret in environment store -> redeploy/reload backend -> run smoke check -> revoke old key at Gemini/OpenAI console.
3. **MCP Server Auth Tokens:** Stored server-side per organization MCP configuration (`apps/api` encrypted/masked storage); rotate bearer token on MCP host first or in lockstep via org AI integration settings.
4. **`DATABASE_URL` Credentials:** Provision dual DB role or rotate password during low traffic -> update environment secret -> restart API pool -> revoke old role/password.

---

## 6. Database & AI Provider Outage Behavior

- **Database Connection Failure:** `/api/v1/health` reports `database_connected: false`; async SQLAlchemy connection pool (`pool_pre_ping`) detects dropped sockets; mutating API routes fail cleanly with structured HTTP 500/503 JSON envelopes rather than partial commits.
- **AI / Embedding Provider Outage or Rate Limit (`429`/`5xx`):**
  - Core NBOS workflows (CRM, ERP, Finance, Projects, Tasks, Search, Dashboard) remain **100% operational** without AI availability.
  - `http_client.py` executes bounded retries (`Retry-After` capped at `5.0s`), redacts secrets, and normalizes provider errors into explicit `502`/`503` structured errors.
  - Unconfigured providers (`none`) deterministically fail closed with `503`.
  - Financial totals remain strictly deterministic in backend SQL/Decimal arithmetic — never computed by an LLM.

---

## 7. Data Export Strategy & Incident Response Basics

- **Data Export:** Tenant finance exports via API (`/api/v1/organizations/{org_id}/finance/...`) plus full organization logical extracts via `pg_dump` or tenant-scoped SQL/JSON exports.
- **Incident Response Basics:**
  1. **Contain:** Revoke compromised sessions (`/api/v1/auth/sessions/{session_id}/revoke`), rotate exposed secrets, or toggle `LLM_PROVIDER=none` / disable compromised MCP servers in organization settings.
  2. **Assess:** Inspect `nbos.http` structured logs (`request_id`), `ai_action_proposals`, `ai_usage_events`, and organization `audit_logs`.
  3. **Recover:** Restore affected tenant/database to pre-incident timestamp via PITR branch or verified `pg_dump`.
  4. **Verify:** Run `validate_env.py`, `/api/v1/health`, and smoke suite before reopening traffic.
