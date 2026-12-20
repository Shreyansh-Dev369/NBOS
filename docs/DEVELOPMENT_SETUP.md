# NBOS Local Development Setup

## 1. Required Runtimes

- **Node.js:** `v24.x` (`npm 11.x`)
- **Python:** `3.12` (recommended for CI & Docker production parity; compatible with `>=3.12,<3.15` including local Python `3.14`)
- **PostgreSQL:** PostgreSQL `16` with `pgvector` extension (`pgvector/pgvector:pg16` Docker image recommended)

## 2. Environment Setup

From the repository root (`D:\NBOS`):

```bash
cp .env.example .env
python scripts/validate_env.py
```

### AI Provider Configuration (Optional)

By default, `.env.example` sets `LLM_PROVIDER=none` and `EMBEDDING_PROVIDER=none`. The application starts normally without external API keys and honestly reports `"Unconfigured"` in `/api/v1/organizations/{org_id}/ai/status` and the Integrations UI.

To enable live Gemini or OpenAI calls locally (keep `.env` untracked):

```env
LLM_PROVIDER=gemini
LLM_API_KEY=your-secret-key
LLM_MODEL=gemini-2.5-flash
EMBEDDING_PROVIDER=gemini
EMBEDDING_API_KEY=your-secret-key
EMBEDDING_MODEL=gemini-embedding-001
```

## 3. Running PostgreSQL + pgvector via Docker

```bash
docker compose -f infra/docker-compose.yml up -d postgres
```

This starts `nbos-postgres` (`pgvector/pgvector:pg16`), runs `infra/postgres/init.sql` to enable `vector` and `pgcrypto`, persists data in volume `nbos_pgdata`, and exposes port `5432`.

To target a hosted PostgreSQL + `pgvector` database (e.g. Neon, Supabase, Cloud SQL), set `DATABASE_URL` in `.env` using `postgresql+asyncpg://...`.

## 4. Backend Setup & Migrations (`apps/api`)

```bash
cd apps/api
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install --upgrade pip
pip install -e ".[dev]"

# Apply migrations to PostgreSQL
alembic upgrade head

# Start FastAPI dev server
uvicorn nbos.main:app --reload --host 0.0.0.0 --port 8000
```

Verify health endpoint: `GET http://localhost:8000/api/v1/health`.

## 5. Frontend Setup (`apps/web`)

```bash
cd apps/web
npm install
npm run dev
```

Open `http://localhost:3000`.
