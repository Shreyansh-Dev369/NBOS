# NBOS V2 — Helpdesk & Customer Support Validation Report

**Module Code:** `helpdesk`  
**Dependency:** `crm` (links to `ERPCustomer`, `CRMContact`, `CRMCompany`, and logs `CRMInteraction` events)  
**Migration:** `0018_v2_marketing_helpdesk`  
**Status:** Implemented & verified on PostgreSQL 16 + `pgvector`

## 1. Capabilities Implemented
- Support ticket lifecycle (`open -> assigned -> in_progress -> waiting -> resolved -> closed`, plus explicit **Reopen** from `resolved`/`closed -> open`).
- Automatic SLA target calculation (`first_response_due_at`, `resolution_due_at`) from active `helpdesk_sla_policies` matched by priority, plus `helpdesk_escalation_rules` and manual escalation emitting `helpdesk.ticket.escalated`.
- Immutable `helpdesk_ticket_history` tracking creation, status transitions, reopens, assignments, and escalations.
- CRM Activity History integration (Workflow G): creating or resolving a ticket linked to a company/contact appends a `CRMInteraction`.
- Secure ticket attachments (`helpdesk_ticket_attachments`) with `is_internal` protection and RBAC-gated streaming downloads.

## 2. Internal-Note Isolation Verification
- Creating/reading internal notes (`is_internal=True`) requires `helpdesk.internal_notes`.
- Dedicated `GET /helpdesk/tickets/{id}/customer-view` strictly strips internal notes and attachments even for Owners.
- Verified in `test_v2_end_to_end_workflows_rbac_and_tenant_isolation`: `SECRET_INTERNAL_ROOT_CAUSE` is hidden from `customer-view`, hidden from callers lacking `helpdesk.internal_notes`, omitted from audit event metadata, and excluded from global search (`total == 0`).

## 3. Explicit Scope Boundaries
- No live inbound/outbound email or WhatsApp ticket synchronization is claimed; disclaimer banner is shown in API and `/app/helpdesk` UI.
