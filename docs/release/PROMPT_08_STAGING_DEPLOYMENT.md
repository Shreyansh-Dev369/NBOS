# PROMPT 08 — STAGING DEPLOYMENT VERIFICATION

**Verification Date:** 2026-12-19  
**Staging Deployment Gate Status:** **BLOCKED** (No live staging host or managed PostgreSQL 16 + `pgvector` database is provisioned/authenticated in this environment)

---

## 1. Selected Hosting & Staging Architecture Inspection

Repository configuration supports two deployment paths without vendor lock-in:

1. **Vercel + Managed PostgreSQL 16 (`pgvector`):**
   - `apps/api/pyproject.toml` declares `[tool.vercel] entrypoint = "src.nbos.main:app"`.
   - `apps/web/next.config.ts` sets `output: "standalone"` for Next.js 16 deployment.
   - `CORS_ORIGINS`, `COOKIE_SECURE=true`, `ENVIRONMENT=staging`, `DATABASE_URL`, `JWT_SECRET_KEY`, and `NEXT_PUBLIC_API_BASE_URL` control cross-origin auth cookies and HTTPS readiness.
2. **Docker Compose Staging Stack (`infra/docker-compose.yml`):**
   - Services: `postgres` (`pgvector/pgvector:pg16` with `infra/postgres/init.sql`), `api` (`infra/docker/api.Dockerfile` running `alembic upgrade head && uvicorn nbos.main:app`), and `web` (`infra/docker/web.Dockerfile` serving Next.js standalone build).

---

## 2. Why Live Hosted Staging Is Currently BLOCKED

- `vercel` CLI (`65.11.0`) is installed but **logged out** (`VERCEL_TOKEN` unset; `vercel-plugin_vercel` requires interactive user sign-in).
- `docker` CLI / Docker Engine is not installed on this workstation.
- No live staging URL (`https://...`), remote staging database (`Neon`/`Supabase`), or GitHub Actions deployment token exists.
- Per Prompt 08 rules, **no hosted staging deployment is claimed** because no remote deployed URL could be provisioned or accessed.

---

## 3. Pre-Staging Local Production-Build Smoke Verification (Not a Substitute for Hosted Staging)

Before hosted staging rollout, the full production build + migration + server boot + smoke suite was executed locally on `127.0.0.1` backed by **live PostgreSQL `16.16` + `pgvector 1.0.0`**:

| Check | Verification Command / Target | Observed Result |
| --- | --- | --- |
| Staging env guard | `ENVIRONMENT=staging COOKIE_SECURE=true` with `scripts/validate_env.py` | **PASS** (rejects non-PG DSN, `<32`-char/default secrets, `COOKIE_SECURE=false`, or missing AI keys) |
| Production frontend build | `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000 npm run build` | **PASS** (`44/44` routes built; Next.js `16.5.1`) |
| Backend ASGI startup & readiness | `uvicorn nbos.main:app --host 127.0.0.1 --port 8000` + `GET /api/v1/health` | **PASS** (`status: "ok"`, `database_connected: true`, `database_dialect: "postgresql"`) |
| Full-stack browser smoke | `E2E_FULL_STACK=1 npx playwright test --workers=1` | **PASS** (`8 passed (3.4m)` covering registration, workspace creation, CRM, Projects/Tasks, Invoices, Dashboard, Search, Auth rejection, and AI safety) |

---

## 4. Exact Staging Rollout & Verification Checklist (Required Once Hosted Access Exists)

1. Provision managed PostgreSQL 16 with `pgvector` (`CREATE EXTENSION IF NOT EXISTS vector;`) and enable daily backups + PITR (see `docs/release/NBOS_V1_BACKUP_AND_RECOVERY.md`).
2. Configure server-side secrets (`ENVIRONMENT=staging`, `DATABASE_URL`, strong 32+ char `JWT_SECRET_KEY`, `COOKIE_SECURE=true`, `CORS_ORIGINS=["https://<staging-web-domain>"]`, `TRUST_PROXY_HEADERS=true`, and optional `LLM_*`/`EMBEDDING_*`).
3. Run `python scripts/validate_env.py` and `alembic upgrade head` against staging DB.
4. Deploy `apps/api` and `apps/web` (`NEXT_PUBLIC_API_BASE_URL=https://<staging-api-domain>`).
5. Verify over live HTTPS:
   - `GET https://<staging-api-domain>/api/v1/health` -> `database_connected: true`, `database_dialect: "postgresql"`
   - Sign up / sign in with synthetic account, confirm `HttpOnly; Secure; SameSite=...` cookies and CSRF double-submit enforcement
   - Create isolated test org, CRM lead/deal, Project/Task, Invoice, verify Dashboard & Search updates, test AI assistant if configured, and verify `401`/`403` rejection on unauthorized requests.

See `docs/release/NBOS_V1_BACKUP_AND_RECOVERY.md` for backup retention, PITR requirements, migration recovery, deployment rollback, secret rotation, and incident response procedures.
