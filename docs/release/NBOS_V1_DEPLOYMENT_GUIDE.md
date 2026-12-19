# NBOS V1 — PRODUCTION DEPLOYMENT GUIDE

**Deployment Architecture:** Containerized or managed service deployment matching the existing repository infrastructure ([infra/docker-compose.yml](file:///D:/NBOS/infra/docker-compose.yml), [api.Dockerfile](file:///D:/NBOS/infra/docker/api.Dockerfile), [web.Dockerfile](file:///D:/NBOS/infra/docker/web.Dockerfile)) — PostgreSQL 16 with `pgvector`, FastAPI backend (`apps/api`), and Next.js standalone frontend (`apps/web`).

---

## 1. Prerequisites

- **Database:** PostgreSQL 16 with the `pgvector` extension (`pgvector/pgvector:pg16`).
- **Backend Runtime:** Python `3.12+` (verified in CI on Python `3.12`; verified locally on `3.14.6`).
- **Frontend Runtime:** Node.js `24` (build-time `NEXT_PUBLIC_API_BASE_URL` baked during `next build`).
- **TLS / Reverse Proxy:** HTTPS termination in front of both frontend and backend origins (required when `COOKIE_SECURE=true`).

---

## 2. Environment Variables Reference

Copy [.env.example](file:///D:/NBOS/.env.example) and set all production secrets prior to startup. Run [validate_env.py](file:///D:/NBOS/scripts/validate_env.py) before booting containers.

| Variable | Required in Production | Purpose / Constraint |
| --- | --- | --- |
| `ENVIRONMENT` | Yes (`production` or `staging`) | Enables strict boot checks (`JWT_SECRET_KEY`, PostgreSQL `DATABASE_URL`, `COOKIE_SECURE`). |
| `DATABASE_URL` | Yes | Must use PostgreSQL (`postgresql+asyncpg://user:pass@host:5432/db`). |
| `JWT_SECRET_KEY` | Yes | Non-default cryptographically random string, `>= 32` characters (`dev-only` rejected). |
| `JWT_ACCESS_TTL_MINUTES` | Recommended (`15`) | Short-lived access JWT lifetime. |
| `JWT_REFRESH_TTL_DAYS` | Recommended (`14`) | Sliding session / refresh token window. |
| `COOKIE_SECURE` | Yes (`true`) | Enforced `true` in `staging`/`production`. |
| `COOKIE_SAMESITE` | Yes (`lax` or `strict`) | Use `none` with `COOKIE_SECURE=true` only if frontend & API sit on distinct top-level sites. |
| `CORS_ORIGINS` | Yes | JSON array of allowed frontend origins (e.g. `["https://app.example.com"]`). |
| `TRUST_PROXY_HEADERS` | Optional (`false`) | Set `true` **only** behind a trusted reverse proxy that overwrites `X-Forwarded-For`. |
| `RATE_LIMIT_ENABLED` | Recommended (`true`) | Enables login & API rate limits; tune `RATE_LIMIT_LOGIN_PER_MINUTE` / `RATE_LIMIT_API_PER_MINUTE`. |
| `LLM_PROVIDER` | Optional (`none` \| `gemini` \| `openai`) | Server-side AI chat provider (`none` fails honestly with `503` without fabricating output). |
| `LLM_API_KEY` | When `LLM_PROVIDER != none` | Provider API credential stored server-side only. |
| `LLM_MODEL` | Optional (`gemini-2.5-flash`) | Default tenant chat model identifier (`^[A-Za-z0-9._:-]{2,120}$`). |
| `EMBEDDING_PROVIDER` | Optional (`none` \| `gemini` \| `openai`) | Vector embedding provider for RAG document indexing. |
| `EMBEDDING_API_KEY` | When `EMBEDDING_PROVIDER != none` | Embedding credential (falls back to `LLM_API_KEY` only when `EMBEDDING_PROVIDER == LLM_PROVIDER`). |
| `EMBEDDING_MODEL` | Optional (`gemini-embedding-001`) | Default embedding model identifier. |
| `AI_MAX_UPLOAD_BYTES` | Optional (`10485760`) | Max RAG document upload size (default 10 MiB). |
| `NEXT_PUBLIC_API_BASE_URL` | Yes (build & runtime) | Public origin of the FastAPI API reachable by user browsers. |
| `NEXT_PUBLIC_APP_ENV` | Optional (`production`) | Environment label exposed to web client. |
| `NBOS_CONTACT_WEBHOOK_URL` | Optional | Webhook destination for marketing `/contact` form; omit to report honest unconfigured state. |
| `NBOS_CONTACT_WEBHOOK_SECRET` | Optional | Bearer secret header sent to `NBOS_CONTACT_WEBHOOK_URL`. |

---

## 3. Database Setup & Migrations

1. Provision PostgreSQL 16 (`pgvector/pgvector:pg16`) and ensure the `vector` extension is enabled ([init.sql](file:///D:/NBOS/infra/postgres/init.sql)):
   ```sql
   CREATE EXTENSION IF NOT EXISTS vector;
   ```
2. Validate configuration and apply migrations cleanly from `apps/api`:
   ```bash
   python scripts/validate_env.py
   cd apps/api
   alembic upgrade head
   ```
3. Note: SQLite is supported only for isolated unit tests (`Base.metadata.create_all`) and local smoke runs; full Alembic revisions (`0001`–`0013_v1_release_hardening`) target PostgreSQL 16 + `pgvector`.

---

## 4. Build & Start Commands

### Container Deployment (`infra/docker-compose.yml` Pattern)

```bash
docker compose -f infra/docker-compose.yml --env-file .env up -d --build
```

- **API container** ([api.Dockerfile](file:///D:/NBOS/infra/docker/api.Dockerfile)): runs `alembic upgrade head && uvicorn nbos.main:app --host 0.0.0.0 --port 8000`.
- **Web container** ([web.Dockerfile](file:///D:/NBOS/infra/docker/web.Dockerfile)): builds Next.js standalone bundle with `NEXT_PUBLIC_API_BASE_URL` baked at build time and starts via `node server.js` (listening on port `3000`).

### Manual / Platform-as-a-Service Build & Start

**Backend (`apps/api`):**
```bash
pip install -e .
alembic upgrade head
uvicorn nbos.main:app --host 0.0.0.0 --port 8000
```

**Frontend (`apps/web`):**
```bash
npm ci
NEXT_PUBLIC_API_BASE_URL=https://api.example.com npm run build
# When deploying output: "standalone" directly without Docker:
# copy .next/static into .next/standalone/.next/static and run:
node .next/standalone/server.js
```

---

## 5. AI Provider & MCP Configuration

- **AI Providers:** Set `LLM_PROVIDER` (`gemini` or `openai`), `LLM_API_KEY`, `EMBEDDING_PROVIDER`, and `EMBEDDING_API_KEY`. Use the in-app **AI Usage & Quotas** console (`/app/ai/usage`, requires `ai.manage`) to enable/disable models per organization and configure `daily_request_limit` / `monthly_token_limit`.
- **MCP Servers:** Register internal or vetted HTTPS MCP servers from **Integrations & MCP** (`/app/integrations`, requires `integrations.manage`). Private/loopback/link-local SSRF targets are blocked by server validation (`ai/security.py`), and discovered tools remain disabled until explicitly allowlisted per tenant.

---

## 6. Health Verification & Observability

- **API Liveness & DB Readiness:**
  ```bash
  curl -sf https://api.example.com/api/v1/health
  ```
  Expected HTTP `200` JSON: `{"status":"ok","database_connected":true,"database_dialect":"postgresql",...}`. (`/health` is also exposed for container healthchecks.)
- **Correlation IDs & Structured Logs:** FastAPI emits JSON logs (`nbos.http`) with request duration and `X-Correlation-ID` response headers.

---

## 7. Rollback & Troubleshooting

- **Application Rollback:** Re-deploy the previous immutable API and Web image digests or Git release tag (`2aca744` / prior verified tag).
- **Schema Rollback:** If rolling back across `0013_v1_release_hardening`, execute:
  ```bash
  cd apps/api
  alembic downgrade 0012_prompt06_ai_intelligence
  ```
- **Common Deployment Failures:**
  - *Boot failure with `COOKIE_SECURE` / `JWT_SECRET_KEY` error:* Verify `ENVIRONMENT=production`, `COOKIE_SECURE=true`, PostgreSQL `DATABASE_URL`, and a non-default `JWT_SECRET_KEY` >= 32 characters.
  - *Cookie auth / CSRF `403` errors across subdomains:* Confirm `CORS_ORIGINS` includes the exact frontend origin and reverse proxy forwards `Origin` and `X-NBOS-CSRF` headers unchanged.
  - *Web UI client calls hitting `localhost:8000` in production:* Rebuild `apps/web` with `NEXT_PUBLIC_API_BASE_URL` set at `next build` time (`output: "standalone"` inlines `NEXT_PUBLIC_*` during build).
