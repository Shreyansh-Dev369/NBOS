# NBOS REST API Reference (Version 1)

Base path: `/api/v1`  
Authentication: `Authorization: Bearer <access_token>` or `HttpOnly` cookies (`nbos_access_token`) with CSRF header `X-NBOS-CSRF` on cookie-authenticated mutations.  
Error format: `{ "error": { "code": string, "message": string, "details"?: any, "request_id": string } }`.

---

## 1. Health & Auth

| Method | Path | Auth / Permission | Purpose |
|---|---|---|---|
| `GET` | `/health`, `/api/v1/health` | Public | Liveness + live PostgreSQL DB connectivity probe |
| `POST` | `/api/v1/auth/register` | Public | Register user account & start session |
| `POST` | `/api/v1/auth/login` | Public | Authenticate credentials & rotate refresh token |
| `POST` | `/api/v1/auth/refresh` | Refresh token/cookie | Rotate refresh session & mint new JWT |
| `POST` | `/api/v1/auth/logout` | Session | Revoke current refresh session |
| `GET` | `/api/v1/auth/me` | Authenticated | Current user profile & active org memberships |

---

## 2. Organizations, RBAC, Modules, Governance & AI Foundation

| Method | Path | Gate | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/organizations` | Authenticated | Create new tenant workspace with system roles & initial modules |
| `GET` | `/api/v1/organizations/{org_id}` | `org.read` | Read organization profile |
| `PATCH` | `/api/v1/organizations/{org_id}` | `org.update` | Update organization profile & locale/currency |
| `POST` | `/api/v1/organizations/{org_id}/switch` | Active member | Persist active org in session |
| `GET` | `/api/v1/permissions` | Authenticated | List canonical NBOS permission catalog |
| `GET` / `POST` | `/api/v1/organizations/{org_id}/roles` | `roles.read` / `roles.manage` | List or create custom tenant roles |
| `GET` / `PATCH` | `/api/v1/organizations/{org_id}/members...` | `members.read` / `members.manage` | List members or update role/status |
| `GET` / `POST` | `/api/v1/organizations/{org_id}/invitations` | `members.read` / `members.invite` | List or generate invitation tokens |
| `POST` | `/api/v1/invitations/accept` | Authenticated | Accept invitation token into organization |
| `GET` / `PUT` | `/api/v1/organizations/{org_id}/modules[/{module_code}]` | `modules.read` / `modules.configure` | Inspect or toggle per-tenant module enablement |
| `GET` | `/api/v1/organizations/{org_id}/audit-events` | `audit.read` | Paginated immutable audit log |
| `GET` / `POST` | `/api/v1/organizations/{org_id}/notifications[/{id}/read]` | `notifications.read` | List or mark personal tenant notifications read |
| `GET` | `/api/v1/organizations/{org_id}/integrations` | `integrations.read` | Honest connector state (`disconnected` unless configured) |
| `GET` / `POST` | `/api/v1/organizations/{org_id}/ai/*` | `ai_assistant` + `ai.use` / `ai.knowledge.write` | Provider status (`none` when unconfigured), knowledge source registration, execution log |

---

## 3. Shared Task Management (`/organizations/{org_id}/tasks`)

Module gate: `tasks`.

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` / `POST` | `/labels` | `tasks.read` / `tasks.write` | List or create task labels |
| `GET` | `` | `tasks.read` | Paginated tasks with `view` (`all`/`my`/`team`/`overdue`/`completed`), status, priority, assignee, search, sort |
| `POST` | `` | `tasks.write` | Create workspace task (priority, due date, labels, recurrence) |
| `GET` | `/{task_id}` | `tasks.read` | Full task detail with comments, blocking dependencies, activity timeline |
| `PATCH` | `/{task_id}` | `tasks.write` | Update status, assignee, priority, due date, recurrence |
| `DELETE` | `/{task_id}` | `tasks.delete` | Delete task with dependency cleanup |
| `POST` | `/{task_id}/comments` | `tasks.read` | Add comment to task timeline |
| `POST` / `DELETE` | `/{task_id}/dependencies[/{dependency_id}]` | `tasks.write` | Add (with cycle guard) or remove blocking dependency |

---

## 4. ERP Core (`/organizations/{org_id}/erp`)

Module gate: `erp_core`.

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/summary` | `erp_core.read` | Counts and totals (`products`, `customers`, `vendors`, `sales`, `purchases`) |
| `GET` / `POST` | `/departments` | `erp_core.read` / `erp_core.write` | Manage organization departments |
| `GET` / `POST` / `PATCH` | `/products[/{product_id}]` | `erp_core.read` / `erp_core.write` | Catalog products/services with SKU & price |
| `POST` / `GET` | `/products/{product_id}/adjust-stock`, `/movements` | `erp_core.write` / `erp_core.read` | Transactional stock adjustment (`>= 0` guard) & movement history |
| `GET` / `POST` / `PATCH` | `/customers[/{customer_id}]` | `erp_core.read` / `erp_core.write` | Canonical customer directory shared with CRM & Finance |
| `GET` / `POST` / `PATCH` | `/vendors[/{vendor_id}]` | `erp_core.read` / `erp_core.write` | Canonical vendor directory shared with Finance |
| `GET` / `POST` | `/sales` | `erp_core.read` / `erp_core.write` | Record customer sales (auto-deducts tracked stock) |
| `GET` / `POST` | `/purchases` | `erp_core.read` / `erp_core.write` | Record vendor purchases (auto-increments tracked stock) |

---

## 5. CRM (`/organizations/{org_id}/crm`)

Module gate: `crm` (depends on `tasks` and `erp_core`).

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/pipeline` | `crm.read` | Active sales pipeline and stages |
| `GET` | `/analytics` | `crm.read` | Real DB counts & pipeline/won values by stage |
| `GET` / `POST` | `/companies`, `/contacts` | `crm.read` / `crm.write` | Company & contact management |
| `GET` / `POST` | `/leads` | `crm.read` / `crm.write` | Create & search leads |
| `GET` / `PATCH` | `/leads/{lead_id}` | `crm.read` / `crm.write` | Lead detail (interactions + shared tasks) & updates |
| `POST` | `/leads/{lead_id}/convert` | `crm.write` (+ `erp_core`) | Idempotent transactional conversion to `CRMCompany` + `CRMContact` + `ERPCustomer` |
| `GET` / `POST` / `PATCH` | `/deals[/{deal_id}]` | `crm.read` / `crm.write` | Deals management and validated stage transitions |
| `POST` | `/{entity_type}/{entity_id}/interactions` | `crm.write` | Record customer call/email/meeting/note |
| `POST` | `/{entity_type}/{entity_id}/tasks` | `crm.write` (+ `tasks`) | Create linked follow-up task in Shared Tasks |

---

## 6. Finance (`/organizations/{org_id}/finance`)

Module gate: `finance` (depends on `erp_core`).

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/summary` | `finance.read` | Cash received, total invoiced, outstanding balance, expenses, net difference, monthly trends |
| `GET` / `POST` | `/categories` | `finance.read` / `finance.write` | Income & expense categories |
| `GET` / `POST` / `PATCH` | `/transactions[/{transaction_id}]` | `finance.read` / `finance.write` | Date-filterable income/expense records |
| `GET` | `/export/transactions.csv` | `finance.read` | CSV export with filter support |
| `GET` / `POST` | `/invoices` | `finance.read` / `finance.write` | Server-calculated multi-line customer invoices |
| `GET` | `/invoices/{invoice_id}` | `finance.read` | Invoice detail with line items and payment history |
| `POST` | `/invoices/{invoice_id}/issue` | `finance.write` | Finalize draft invoice to issued status |
| `POST` | `/invoices/{invoice_id}/void` | `finance.approve` | Void unpaid invoice (`409` if payments exist) |
| `POST` | `/invoices/{invoice_id}/payments` | `finance.write` | Record partial/full payment (`409` overpayment rejected) + income ledger entry |
| `GET` | `/invoices/{invoice_id}/pdf` | `finance.read` | Pure-Python `%PDF-1.4` invoice rendering |

---

## 7. Project Management & Cross-Module Dashboard

| Method | Path | Gate | Purpose |
|---|---|---|---|
| `GET` / `POST` | `/organizations/{org_id}/projects` | `projects` + `projects.read`/`write` | List accessible projects (object-level RBAC) or create project |
| `GET` / `PATCH` | `/organizations/{org_id}/projects/{project_id}` | `projects` + member/manager check | Project detail with server-derived `progress_percent` or update |
| `POST` | `/organizations/{org_id}/projects/{project_id}/members` | `projects.manage` | Assign member with role (`lead`/`contributor`/`viewer`) |
| `POST` / `PATCH` | `/organizations/{org_id}/projects/{project_id}/milestones[/{milestone_id}]` | `projects.write` + non-viewer | Manage project milestones |
| `POST` | `/organizations/{org_id}/projects/{project_id}/tasks` | `projects.write` + `tasks` | Create shared task linked to project & milestone |
| `POST` | `/organizations/{org_id}/projects/{project_id}/comments` | `projects.read` + member | Post project discussion comment |
| `GET` | `/organizations/{org_id}/dashboard/summary` | `org.read` | Role-aware cross-module summary (`date_from`, `date_to` optional), strictly gated per module & permission |
