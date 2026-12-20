# NBOS Version 2 — Known Limitations, Deferred Scope & Open Blockers

**Audit Date:** 2026-12-20

---

## 1. Retained External V1 Release Blockers (STILL OPEN — NOT Resolved)

| ID | Blocker | Observed State | Production Impact |
|---|---|---|---|
| **BLK-01** | Live external AI provider credentials (`LLM` & `Embeddings`) | `GEMINI_API_KEY` / `LLM_API_KEY` unset; `OPENAI_API_KEY` returned HTTP `401` during Prompt 09 probe. NBOS runs honestly in `Unconfigured` mode (`LLM_PROVIDER=none`, `EMBEDDING_PROVIDER=none`). | Live AI chat, RAG embedding generation, and agent inference remain unavailable until valid credentials are supplied. |
| **BLK-02** | Remote GitHub Actions CI run | `gh` CLI absent locally and commits remain unpushed to `origin/main`. All checks reproduced locally only. | Unverified remote CI execution on GitHub runners. |
| **BLK-03** | Hosted cloud staging deployment | `vercel` CLI logged out; no cloud PostgreSQL instance provisioned. | No live cloud staging URL verified yet. |
| **BLK-04** | Managed cloud PostgreSQL PITR drill | Only local PG16 `pg_dump`/`pg_restore` verified in V1. | Cloud automated backups/PITR await hosted DB provisioning. |

---

## 2. Explicit Non-Claims & Honest Integration Boundaries

- **Payroll Statutory Compliance:** Ships exclusively with org-configured `GENERIC` rule sets (`statutory_compliance_claimed = False`). No jurisdiction-specific statutory tax brackets, PF/ESI/FICA/NIC rates, or labour-law filings are hardcoded or claimed.
- **HRMS Attendance & Recruitment:** Manual web check-in/out and manager-approved corrections only — no GPS geofencing, biometric hardware, or external job-board syndication.
- **Warehouse Operations:** No camera/hardware barcode scanning integration.
- **Supply Chain Tracking:** Manual internal shipment records (`tracking_source = "internal_manual"`) — no live carrier APIs or GPS telemetry.
- **Marketing Delivery & Metrics:** No fabricated impressions/CTR/CPC and no live email, SMS, WhatsApp, or ad-platform integrations.
- **Helpdesk Channels:** Web UI and API only — no live inbound/outbound email or WhatsApp ticket sync.

---

## 3. UI vs API Scope Boundaries (Honest Disclosure)

Core workflows across all 9 V2 modules have working frontend pages under `/app/*`. Secondary backend API capabilities that are implemented, tested, and documented but do **not** yet have dedicated modal/drawer forms in the V2 React pages include:
- HRMS employee confidential document upload/download UI form (backend upload/download/RBAC tested in PG16).
- HRMS attendance correction request/approval modal (API implemented).
- Payroll salary structure/component builder form and ad-hoc adjustment modal (API + QA seed implemented).
- Procurement RFQ & supplier quotation comparison UI forms, supplier document upload UI, and purchase return creation form (backend APIs implemented).
- Helpdesk escalation rule editor and attachment upload/download UI (backend APIs implemented).
- **Workflow D Automation:** `inventory_reservations` and `sales_deduction` APIs work with concurrency protection, but automatic stock reservation triggered directly from V1 CRM Deal stage transitions is deferred to a future iteration.

---

## 4. Local Workstation & Tooling Notes

- **Host Virtual Memory (8 GB RAM Windows Workstation):** Running a single-process `eslint .` across all ~100 files simultaneously hit Node V8's `Zone Allocation failed` OOM when commit headroom was tight. Splitting ESLint into 4 sequential directory batches (`apps/web/src/app/app/*` V2, `components/lib/__tests__/e2e`, V1 app modules, and root `src/app`) and running Vitest with `--maxWorkers=1 --no-file-parallelism` completed with exit code `0` across every file.
- **Next.js `standalone` Output Warning:** `next start` logs a warning because `next.config.ts` sets `output: "standalone"`. Local QA works cleanly; production container deployments should run `node .next/standalone/server.js`.
- **PostgreSQL Windows Lifecycle:** Local PostgreSQL 16 runs natively from `D:\pg16_nbos` (Docker CLI is absent on this workstation).
