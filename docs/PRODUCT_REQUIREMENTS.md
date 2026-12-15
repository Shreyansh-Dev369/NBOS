# NBOS Version 1 — Product Requirements

## 1. Vision & Philosophy

- **Product Name:** NBOS (Narayana Business Operating Systems)
- **Philosophy:** One platform. Every business. Its own operating system.
- **Goal:** Replace fragmented spreadsheets, disconnected CRM/ERP/finance tools, and opaque SaaS templates with a unified, configurable multi-tenant operating system backed by honest, governed AI.

## 2. Foundation Requirements (Completed in Current Milestone)

1. **Account & Organization Onboarding:** Users register securely, establish private business organizations with locale/currency/industry configuration, and choose initial modules.
2. **Multi-Tenancy:** Strict server-side isolation between organizations across all records, members, roles, modules, audit events, notifications, integrations, and AI knowledge sources.
3. **RBAC & Team Governance:** Support system roles (`owner`, `admin`, `manager`, `employee`) plus custom tenant roles with granular permission codes; support member invitations and role changes while protecting the final active owner.
4. **Configurable Modules:** Organizations enable or disable core modules (`tasks`, `erp_core`, `crm`, `finance`, `projects`, `ai_assistant`) with dependency checks and data preservation on disablement.
5. **Auditability & Notifications:** Append-only audit events for authentication, security denials, module changes, role changes, and data mutations; permission-filtered user notifications.
6. **Honest AI & Integration Boundaries:** Provider-independent LLM/embedding adapter layer that surfaces `"unconfigured"` cleanly when API keys are absent, plus integration catalog showing `"disconnected"` until real credentials and sync handlers are added.

## 3. Core Business Module Scope (Next Implementation Phases)

- **CRM:** Leads, contacts, companies, deals, pipeline stages, lead ownership/conversion, interaction history, follow-up reminders, analytics.
- **ERP Core:** Departments/units, products & services, customers, vendors, purchase/sales records, basic inventory foundations, documents.
- **Finance:** Income/expense records, categories, transactions, invoices, payment statuses, billing/vendor payment records, accurate currency summaries, report exports.
- **Project Management:** Projects, members, milestones, deadlines, task assignments, priorities, progress tracking, comments, project permissions.
- **Task Management:** Shared personal, team, CRM, and project tasks with statuses, priorities, due dates, comments, dependencies, and notifications.
- **AI & ML Layer:** Permission-aware RAG document ingestion/retrieval (`pgvector`), controlled AI action proposals with explicit human approval, MCP gateway connectors, and validated Scikit-learn models where sufficient real historical data exists.
