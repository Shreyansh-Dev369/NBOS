# NBOS V2 — Marketing Management Validation Report

**Module Code:** `marketing`  
**Dependency:** `crm` (links directly to `CRMLead` and `CRMDeal`)  
**Migration:** `0018_v2_marketing_helpdesk`  
**Status:** Implemented & verified on PostgreSQL 16 + `pgvector`

## 1. Capabilities Implemented
- Campaigns (`marketing_campaigns`) with objective, channel, status, dates, budgets, and live computed DB metrics (recorded spend, remaining budget, attributed leads, converted leads, attributed deals, won deal value).
- Audience segments (`marketing_segments`) targeting CRM `leads`, `contacts`, or `companies`.
- Campaign activities (`marketing_campaign_activities`) and recorded expenses (`marketing_campaign_expenses`).
- CRM lead/deal attribution (`marketing_lead_attributions` + nullable `crm_leads.source_campaign_id`), emitting `marketing.lead.attributed` workflow events (Workflow F).

## 2. Explicit Scope Boundaries
- No fabricated advertising metrics (impressions, CTR, CPC) are displayed.
- No live email, SMS, WhatsApp, or ad-platform delivery integration is claimed; explicit disclaimer banner is shown in API and `/app/marketing` UI.
