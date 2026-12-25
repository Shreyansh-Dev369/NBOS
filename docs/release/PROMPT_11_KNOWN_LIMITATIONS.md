# NBOS Version 2.1 — Known Limitations, Deferred Scope & Open Blockers

**Audit Date:** 2026-12-25

---

## 1. Retained External Release Blockers (STILL OPEN — NOT Resolved)

| ID | Blocker | Observed State | Production Impact |
|---|---|---|---|
| **BLK-01** | Live external AI provider credentials (`LLM` & `Embeddings`) | `LLM_PROVIDER=none`, `EMBEDDING_PROVIDER=none` locally (`GEMINI_API_KEY` / `LLM_API_KEY` unset; `OPENAI_API_KEY` returned `401` during Prompt 09). `UnconfiguredLLMProvider` raises honest `ProviderNotConfiguredError`. | Live AI chat completions, RAG embedding generation, and agent inference remain unavailable until valid credentials are supplied. |
| **BLK-02** | Remote GitHub Actions CI run | Branch `main` remains unpushed ahead of `origin/main` (no push executed in Prompt 11 without verified remote repo & credentials). All checks reproduced locally. | Unverified remote CI execution on GitHub runners. |
| **BLK-03** | Hosted cloud staging deployment | No hosted cloud staging URL or cloud PostgreSQL instance provisioned. | Cloud staging smoke/E2E verification awaits provisioning. |
| **BLK-04** | Managed cloud PostgreSQL PITR drill | Only local PostgreSQL 16 verification and V1 `pg_dump`/`pg_restore` executed. | Automated cloud backups/PITR await hosted DB provisioning. |

---

## 2. Explicit Non-Claims & Honest Integration Boundaries

- **Payroll Statutory Compliance:** Ships exclusively with org-configured `GENERIC` rule sets (`statutory_compliance_claimed = False`). No jurisdiction-specific statutory tax brackets, PF/ESI/FICA/NIC rates, or labour-law filings are hardcoded or claimed.
- **HRMS Attendance & Recruitment:** Manual web check-in/out and manager-approved corrections only — no GPS geofencing, biometric hardware, or external job-board syndication.
- **Warehouse Operations:** No camera/hardware barcode scanning integration.
- **Supply Chain Tracking:** Manual internal shipment records (`tracking_source = "internal_manual"`) — no live carrier APIs or GPS telemetry.
- **Marketing Delivery & Metrics:** No fabricated impressions/CTR/CPC and no live email, SMS, WhatsApp, or ad-platform integrations.
- **Helpdesk Channels:** Web UI and API only — no live inbound/outbound email or WhatsApp ticket sync.
- **CRM-to-Inventory Trigger:** Explicit opt-in only (`auto_reserve_on_win = True` plus complete `product_id`, `warehouse_id`, positive `product_quantity`, and `track_inventory = True`). Deals lacking product details or opt-in never auto-reserve stock.
- **Finance Expense Aggregate in AI:** Individual salaries, payroll runs, and payslips are strictly excluded from AI tools/context, though reconciled payroll totals posted as a single aggregate Finance expense entry can appear inside Finance's aggregate expense sum.

---

## 3. Remaining Secondary API-Only Configuration Forms (Non-Blocking)

The core operational UI workflows identified in Prompt 10 (HRMS docs & attendance corrections, Payroll components/adjustments/review/approval/payslip breakdown, Procurement RFQs/quotations/comparison/selection/returns/supplier docs, Helpdesk attachments/SLA policies/escalation rules/internal-vs-customer separation, and CRM Deal Inventory Reservation) are now complete in V2.1. The following lower-frequency admin setup actions remain available via authenticated REST APIs without dedicated modal forms:

- Creating new HRMS leave types and leave policies.
- Building new Payroll salary structures via a multi-line structure composer modal.
- Creating new Procurement purchase requests (PRs) from the UI (PR viewing, submission, approval/rejection, RFQs, quotes, POs, GRNs, invoices, and returns are in UI).
- Creating new Warehouse inter-site stock transfers from the UI (viewing/tracking exists in UI).
- Adding Marketing expenses and audience segments from the UI (campaign creation and attribution exist in UI).

---

## 4. Local Workstation & Tooling Notes

- **8 GB RAM Windows Workstation:**
  - Running single-process `eslint .` across the full repo can trigger Node V8 OOM; run ESLint in sequential directory batches and Vitest with `--maxWorkers=1 --no-file-parallelism`.
  - `next build` static page generation defaults to 7 workers on this host, which exceeded tight Windows virtual commit headroom (`~928 MB` free) and exited with code `134`. Added an opt-in `NEXT_BUILD_CPUS` environment variable in `apps/web/next.config.ts` (`NEXT_BUILD_CPUS=2` generated `53/53` static pages cleanly with `BUILD_EXIT=0`; unset behavior is unchanged).
- **Next.js `standalone` Output Warning:** `next start` logs a harmless warning locally because `next.config.ts` sets `output: "standalone"`. Containerized production deployments should run `node .next/standalone/server.js`.
- **Minor Mobile Header Polish (`390x844`):** Zero horizontal overflow occurs across tested mobile views, though the top breadcrumb truncates tightly beside the 5 header icon buttons (e.g., `Overview > H`).
- **PostgreSQL 16 Windows Service:** Local PG16 + `pgvector` runs natively from `D:\pg16_nbos` (Docker CLI is absent locally).
- **QA Credential File:** `D:\NBOS\.env.qa` is gitignored and never printed or committed.
