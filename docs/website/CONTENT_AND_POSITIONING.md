# NBOS Website Content & Positioning

## 1. Core Positioning Strategy

NBOS (`Narayana Business Operating Systems`) positions itself unambiguously as a **configurable Business Operating System** rather than a point CRM, accounting tool, or task manager:

- **Primary Positioning Tagline:** `Your business. Your modules. Your operating system.`
- **Hero Headline (`/` H1):** `Everything in your business. Finally connected.`
- **Platform Philosophy Headline (`/` Section C):** `One platform. Every business. Its own operating system.`
- **Closing Conversion Headline (`/` Final CTA):** `Give your business one place to work.`

Three immediate questions answered above/near the fold:
1. **What NBOS is:** One modular multi-tenant operating environment covering CRM, ERP Core, Finance, Projects, Tasks, and governed AI.
2. **What problem it solves:** Replaces fragmented tools and duplicated customer spreadsheets with shared relational entities (`ERPCustomer`, shared users, cyclic-guarded tasks, and ledger entries).
3. **Why consider NBOS:** Organizations enable only the modules they operate now, expand with backend-validated dependencies, and enforce object-level and 34-key RBAC controls without migrating platforms.

---

## 2. Content Truthfulness & Anti-Slop Guardrails

All public website copy obeys strict codebase verification rules derived from `apps/api/src/nbos/domain/modules.py`, `domain/permissions.py`, and `docs/SECURITY_MODEL.md`:

- **Explicit Demo Framing:** Every illustrative interface mockup displays `"SAMPLE WORKSPACE · V1"`, `"Illustrative"`, `"Illustrative Preview"`, or `"Sample Pipeline"` labels so preview figures are never confused with customer results.
- **No Fabricated Social Proof:** Zero invented customer logos, unverified testimonials, fake user counts, awards, founder bios, headcounts, or office addresses appear anywhere.
- **Implemented vs. Planned Boundaries:**
  - *Available in v1:* All 6 core modules (`crm`, `erp_core`, `finance`, `projects`, `tasks`, `ai_assistant`), CSV/PDF finance exports, PGVector SQL RAG, SSE assistant, SHA-256 human approval queue (`ai.approve`), Argon2id + HS256/refresh token sessions, HMAC CSRF verification.
  - *Planned / Phase 4:* Automated transactional SMTP email transport, Google Calendar & external messaging adapters, Model Context Protocol external bridges, and validated ML forecasting pipelines.
- **Honest Commercial Status (`/pricing`):** Rather than displaying fake subscription dollar prices or promotional countdown discounts, tier cards present `"Pricing TBD"`, `"Custom / Planned"`, and `"Contact Sales"` alongside a transparent capability breakdown table.
- **Honest Contact Delivery (`/contact` & `/api/contact`):** When `NBOS_CONTACT_WEBHOOK_URL` is absent, submissions do not simulate success; the server returns HTTP `503` (`contact_delivery_unconfigured`) and the UI reveals a clear status banner plus a one-click `"Copy inquiry summary"` helper.
