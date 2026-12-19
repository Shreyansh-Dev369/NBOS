# NBOS Version 1 — Prompt 06 QA & Verification Report

**Test Scope:** Backend static checks, SQLite async full-stack API tests, offline Alembic PostgreSQL DDL checks, Frontend ESLint / TypeScript / Vitest / Production build, Full-Stack Playwright E2E, and 17 Desktop + Mobile Visual QA Screenshots.

---

## 1. Automated Quality & Test Results (Executed Post-Final Code Edit)

| Check | Command | Scope & Result |
| --- | --- | --- |
| Backend Lint | `.venv\Scripts\python.exe -m ruff check src alembic tests` | Passed (`All checks passed!`) |
| Backend Typecheck | `.venv\Scripts\python.exe -m mypy src` | Passed (`Success: no issues found in 98 source files`) |
| Backend Test Suite | `.venv\Scripts\python.exe -m pytest -v` | **44 passed in 72.52s** (0 failed, 0 skipped), covering Prompts 01–06 + 5 Prompt 06 integration suites using real local `FastMCP` server + SQLite async DB |
| Alembic PostgreSQL DDL (Offline) | `.venv\Scripts\alembic.exe upgrade 0001_initial_foundation:0012_prompt06_ai_intelligence --sql` & `downgrade 0012_prompt06_ai_intelligence:0011_project_task_v1_workflows --sql` | Passed (`ALEMBIC_OFFLINE_SQL_OK`) |
| Environment Contract Script | `python scripts\validate_env.py` | Passed with test env config (`ENVIRONMENT=test`, `DATABASE_URL` set) |
| Frontend ESLint | `npm run lint` | Passed (0 errors) |
| Frontend TypeScript | `npm run typecheck` | Passed (0 errors) |
| Frontend Unit & Component Suite | `npx vitest run --maxWorkers=2` | **14 test files passed, 47 passed (47)** (includes new `src/__tests__/prompt06-ai.test.tsx`) |
| Next.js Production Build | `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000 npm run build` | Passed — compiled cleanly across all 44 app routes including `/app/ai/agents`, `/app/ai/workflows`, `/app/integrations` |
| Full-Stack Playwright E2E | `E2E_FULL_STACK=1 PLAYWRIGHT_EXECUTABLE_PATH="C:\Program Files\Google\Chrome\Application\chrome.exe" npx playwright test e2e/prompt06-ai-intelligence.spec.ts e2e/phase3-ai.spec.ts --workers=1` | **2 passed (32.1s)** against live FastAPI (`127.0.0.1:8000`) + `next start` (`127.0.0.1:3000`) + local `FastMCP` process |

---

## 2. Live PostgreSQL 16 + `pgvector` Status

- **Local Status:** Not executed against a live PostgreSQL daemon locally because `docker`, `psql`, and `pg_ctl` are not installed on the workstation (verified via `Get-Command`).
- **CI Definition:** `.github/workflows/ci.yml` configures `pgvector/pgvector:pg16` for both `backend-quality-and-postgres` (`alembic upgrade head` + `pytest -v`) and `e2e-full-stack`.
- **SQLite vs. PostgreSQL Honesty:** All passing local backend and E2E tests ran against SQLite (`sqlite+aiosqlite` fallback vector similarity/lexical ranking). Full `pgvector` `cosine_distance` and `tsvector`/`ts_rank_cd` runtime queries await execution in PostgreSQL 16 CI.

---

## 3. Visual QA Screenshot Inspection (`docs/qa/prompt-06/screenshots/`)

All 17 screenshots were captured by Chromium during the full-stack E2E suite and visually inspected:

1. `01-ai-assistant-light.png` — Light mode desktop layout, adapter unconfigured banner (`LLM: Unconfigured`, `Embeddings: Unconfigured`), Retrieval Controls sidebar, conversation prompt composer.
2. `02-ai-assistant-dark.png` — Dark mode parity across sidebar, retrieval controls, prompt chips, and border contrast.
3. `03-knowledge-overview.png` — File upload, paste text, SSRF-blocked public URL error message, full-width `Authorized Documents` table (`Reprocess` & `Delete` actions), and `Semantic Retrieval Check`.
4. `04-knowledge-collection-detail.png` — Knowledge document `v2` revision view with chunks and immutable `Version History (2)`.
5. `05-knowledge-processing-state.png` — Initial `chunked_unembedded` state with explicit `EMBEDDING_PROVIDER` diagnostic note and `v1` history snapshot.
6. `06-agents-overview.png` — 4 specialist agent cards (`Read-only` / `Staged writes` / `Permitted` badges, aligned `Select` buttons) and Goal runner.
7. `07-agent-execution-detail.png` — `Internal Tool Registry (21)` tab showing risk tiers (`read only`, `low risk write`, `sensitive write`), permissions, caller access, and schema viewer.
8. `08-pending-approval.png` — Pending action proposal showing `create_task`, `low risk write`, expiry timestamp, reason, and canonical JSON payload prior to approval.
9. `09-mcp-integration-settings.png` — Live local `FastMCP` tool execution modal returning `ok 1056ms` JSON payload (`SO-900`, `NBOS Freight`) with registered `Connected` server & default-deny/allowlist tool table behind backdrop.
10. `10-workflow-overview.png` — Workflow overview KPIs, AI-Assisted Workflow Builder, and `Inbound Lead Auto Task` rule (`lead.created`, `Enabled`).
11. `11-workflow-configuration.png` — `Create Workflow Automation` dialog with structured conditions and action builders + immediate enable toggle.
12. `12-workflow-execution-history.png` — `Execution History (1)` confirming real CRM lead creation triggered `lead.created` -> `succeeded` workflow run automatically.
13. `13-ai-administration.png` — Usage telemetry KPIs, provider/capability/user breakdowns, quota limits, live MCP/action ledger rows, and `AI Model & Embedding Registry`.
14. `14-mobile-assistant.png` — `390x844` mobile layout with collapsible navigation, wrapped subnav, adapter status, and stacked date pickers.
15. `15-mobile-knowledge.png` — `390x844` mobile layout on `/app/ai/knowledge` with zero horizontal clipping.
16. `16-permission-restricted-state.png` — Restricted `Employee` session visiting `/app/ai/workflows` displaying clean `"Permission required"` notice naming `ai.workflows.read`.
17. `17-provider-unconfigured-state.png` — Explicit amber `"AI provider not configured on the server"` notice on `/app/ai/agents` with run button safely disabled.

### Visual Defects Found & Resolved During Inspection
1. **`From Date` / `To Date` sidebar clipping (`ai/page.tsx`):** Narrow 2-column date grid clipped `mm/dd/yyyy`; fixed to vertical stacking (`space-y-3`).
2. **Knowledge document table action overflow (`ai/knowledge/page.tsx`):** Document `Delete` action icon clipped inside `lg:col-span-8` when long diagnostic text wrapped; fixed by giving `Authorized Documents` full width above `Semantic Retrieval Check`.
3. **Selected agent button alignment (`ai/agents/page.tsx`):** Missing `flex-1` caused `Selected` button to wrap onto a second line inside the active card; added `min-w-0 flex-1`.
4. **Screenshot timing (`prompt06-ai-intelligence.spec.ts`):** Updated MCP & unconfigured waits so `01`, `09`, and `17` render complete fetched states rather than mid-flight spinners.
