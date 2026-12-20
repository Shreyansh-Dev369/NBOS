# NBOS Version 1 — Prompt 09 Remaining External Blockers

**Audit Date:** 2026-12-20  
**Status:** Every locally executable engineering, database, security, UI, QA, and backup check passes. The remaining blockers below depend strictly on external credentials, remote repository push authorization, or cloud infrastructure outside this workstation.

---

## 1. Blocker Register

| # | Blocker | Current Evidence Observed | Exact Unblock Action Required |
|---|---|---|---|
| **BLK-01** | **Live External AI Provider Credentials (`LLM` & `Embeddings`)** | Probed Windows `OPENAI_API_KEY` against `https://api.openai.com/v1/models` -> HTTP `401`; `GEMINI_API_KEY` and `LLM_API_KEY` are unset. Application runs cleanly in honest `Unconfigured` mode (`503` on inference endpoints; UI status banners shown). | Supply a valid `GEMINI_API_KEY` or `OPENAI_API_KEY` + set `LLM_PROVIDER` / `EMBEDDING_PROVIDER` in environment, then run live streaming chat, token accounting, and real embedding RAG ingestion verification (`apps/api/scripts/` or UI `/app/ai` & `/app/ai/knowledge`). |
| **BLK-02** | **Remote GitHub Actions CI Run on Final Prompt 09 Commit** | `gh` CLI is absent in this environment and local Prompt 09 commits remain unpushed on `main` (per non-negotiable rule against unverified pushes). `.github/workflows/ci.yml` was locally reproduced in full (`ruff`, `mypy`, `alembic` cycle, `pytest 57/57`, `eslint`, `tsc`, `vitest 47/47`, `next build`, Playwright `8/8`, `validate_env`). | Authenticate Git/GitHub (`git push origin main`), wait for `.github/workflows/ci.yml` (`NBOS CI`) jobs (`backend-quality-and-postgres`, `frontend-quality-and-build`, `e2e-full-stack`, `security-hygiene`) to finish green, and record the run ID. |
| **BLK-03** | **Hosted Staging Deployment & Live TLS/CORS Smoke Verification** | `vercel` CLI `65.11.0` reports logged-out state; no managed cloud PostgreSQL 16 + `pgvector` staging URL or secret store is connected. | Authenticate Vercel (`vercel login`) + Railway/Render/Fly/cloud backend & managed PG16 + `pgvector`, configure `ENVIRONMENT=staging`, `COOKIE_SECURE=true`, `CORS_ORIGINS`, same-parent-domain API proxy/host, run `alembic upgrade head`, and execute staging Playwright/curl smoke tests. |
| **BLK-04** | **Managed Cloud Database Automated Backups & PITR Restore Drill** | Local `pg_dump -F c`, `pg_restore`, data parity, `0013` downgrade/upgrade, and restored `pgvector` `<=>` similarity retrieval were tested and **PASSED**. No cloud database provider exists yet to test automated PITR snapshots. | Provision managed PostgreSQL 16 (e.g., Neon, Supabase, RDS, or Railway Managed Postgres), enable automated daily snapshots & WAL PITR retention, perform one timed PITR branch/restore drill, and log RPO/RTO metrics. |

---

## 2. Explicit Scope Notes (Non-Blockers / Not Included in V1)

- **Third-Party SaaS Webhooks / OAuth Connectors:** Email SMTP/IMAP, Google Calendar, WhatsApp Business Cloud API, and external vendor MCP servers remain V1 configuration surfaces unless operator credentials are attached.
- **Reports Module:** Shown cleanly as `Reports [PLANNED]` in navigation; reserved for V2.
