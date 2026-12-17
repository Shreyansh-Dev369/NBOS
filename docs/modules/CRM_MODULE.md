# NBOS V1 CRM Module Architecture & Contracts

**Module Code:** `crm`  
**Frontend Routes:** `/app/crm`, `/app/crm/leads/[leadId]`, `/app/crm/deals/[dealId]`, `/app/crm/contacts/[contactId]`, `/app/crm/companies/[companyId]`  
**Backend Router Prefix:** `/api/v1/organizations/{org_id}/crm`  
**Service & Models:** `apps/api/src/nbos/services/crm_service.py`, `apps/api/src/nbos/db/models/crm.py`, `apps/api/src/nbos/schemas/crm.py`

---

## 1. Module Boundaries & Responsibilities

The CRM module manages pre-sale customer acquisition and revenue pipeline execution within strict multi-tenant boundaries:

- **Companies (`crm_companies`):** Organizational buyer accounts supporting `name`, `industry`, `website`, `email`, `phone`, `owner_user_id`, `erp_customer_id`, and `notes`.
- **Contacts (`crm_contacts`):** Individual stakeholders linked optionally to `company_id`, `erp_customer_id`, and `owner_user_id`.
- **Leads (`crm_leads`):** Prospective buyers capturing `full_name`, `email`, `phone`, `company_name`, `job_title`, `source`, `status` (`new | contacted | qualified | converted | disqualified`), `owner_user_id`, `next_follow_up_at`, `last_activity_at`, and non-destructive `is_archived` archival.
- **Pipelines & Stages (`crm_pipelines`, `crm_pipeline_stages`):** Organization-scoped stages (`Prospecting`, `Qualification`, `Proposal`, `Negotiation`, `Closed Won`, `Closed Lost` seeded on workspace initialization).
- **Deals (`crm_deals`):** Commercial opportunities linked to `pipeline_id`, `stage_id`, `company_id`, `contact_id`, `erp_customer_id`, `owner_user_id`, `value_amount` (`Numeric(14, 2)`), `currency`, `probability` (`0..100`), `expected_close_date`, `status` (`open | won | lost`), and `lost_reason`.
- **Activities & Follow-ups (`crm_interactions`, linked `tasks`):** Typed interactions (`call | email | meeting | note | follow_up`) plus follow-up tasks created inside the Tasks module (`crm/{entity_type}/{id}/tasks`).

All CRM routes require the `crm` module to be enabled (`require_module("crm")`). Reads require `crm.read`, mutations require `crm.write`, deletions require `crm.delete`, lead conversion requires `erp_core` enabled (in addition to `crm.write`), and follow-up task creation requires `tasks` enabled.

---

## 2. Backend API Contracts

| Endpoint | Method | Permissions / Dependencies | Summary |
|---|---|---|---|
| `/pipeline` | `GET` | `crm.read` | Returns default organization pipeline and sorted stages |
| `/analytics` | `GET` | `crm.read` | Date-filterable (`date_from`, `date_to`) lead counts, conversion rate %, open/won/lost deals, follow-up due counts, stage values |
| `/activities` | `GET` | `crm.read` | Chronological recent interactions plus overdue and upcoming follow-up tasks |
| `/leads` | `GET` | `crm.read` | Paginated leads list filtered by `status`, `source`, `owner_user_id`, `date_from`, `date_to`, `include_archived`, `search` |
| `/leads` | `POST` | `crm.write` | Creates lead with email/phone normalization and deduplicated owner assignment notification |
| `/leads/{lead_id}` | `GET` | `crm.read` | Returns lead profile, interactions, and follow-up tasks |
| `/leads/{lead_id}` | `PATCH` | `crm.write` | Updates fields, status (rejected once converted), owner reassignment, archival, or next follow-up |
| `/leads/{lead_id}` | `DELETE` | `crm.delete` | Deletes unconverted lead (`409` if already converted; use archive instead) |
| `/leads/{lead_id}/convert` | `POST` | `crm.write` + `erp_core` enabled | Transactional idempotent conversion into Contact, Company, canonical ERP Customer, and optional initial Deal |
| `/deals` | `GET` | `crm.read` | Paginated deals list filtered by `stage_id`, `status`, `owner_user_id`, `date_from`, `date_to`, `search` |
| `/deals` | `POST` | `crm.write` | Creates commercial deal inheriting `erp_customer_id` from contact/company when omitted |
| `/deals/{deal_id}` | `GET` | `crm.read` | Deal profile + chronological interactions + follow-up tasks |
| `/deals/{deal_id}` | `PATCH` | `crm.write` | Updates deal fields or moves stage, auto-setting `won`/`lost` status, `closed_at`, and `last_activity_at` |
| `/deals/{deal_id}` | `DELETE` | `crm.delete` | Removes deal within tenant scope |
| `/contacts`, `/contacts/{id}` | `GET/POST/PATCH/DELETE` | `crm.read` / `crm.write` / `crm.delete` | Full CRUD + detail hub with linked deals, interactions, and follow-ups |
| `/companies`, `/companies/{id}` | `GET/POST/PATCH/DELETE` | `crm.read` / `crm.write` / `crm.delete` | Full CRUD + detail hub with contacts, deals, interactions, and follow-ups |
| `/{entity_type}/{entity_id}/interactions` | `POST` | `crm.write` | Logs typed CRM activity (`call`, `email`, `meeting`, `note`, `follow_up`) for lead/contact/company/deal |
| `/{entity_type}/{entity_id}/tasks` | `POST` | `crm.write` + `tasks` enabled | Schedules linked follow-up task and dispatches deduplicated notification |

---

## 3. Frontend Architecture

- Wrapped cleanly in `<AppShell>` (`ModuleAccessGuard` checks `crm` module enablement + `crm.read`).
- `/app/crm` implements:
  - Period selector (`All time`, `Last 30 days`, `This month`, `QTD`) refreshing live `/crm/analytics` metrics without hardcoded percentages.
  - 7 workspace views: `Overview`, `Pipeline` (6-column Kanban with optimistic stage transitions, Lost Reason dialog when moving to Lost stage, and automatic rollback on API error), `Leads`, `Deals`, `Contacts`, `Companies`, and `Activities`.
  - Dedicated detail hubs for Leads, Deals, Contacts, and Companies sharing the `CRMInteractionAndTaskPanel` component for chronological timelines and follow-up task creation.
- **Notifications scope:** In-app notification records are deduplicated via `create_notification_if_absent` upon lead/deal owner assignment. External email or push providers are not claimed or integrated in V1.
