# NBOS Complete Website & Product UI/UX Redesign — Implementation Plan

**Project:** NBOS (Narayana Business Operating Systems)  
**Repository:** `D:\NBOS`  
**Date:** 2026-12-16  
**Scope:** End-to-end visual, architectural, and UX redesign across the public marketing website (`/`), authentication & onboarding (`/login`, `/register`, `/onboarding`), and authenticated multi-tenant application (`/app/**`) while preserving 100% of working backend APIs, tenant isolation, RBAC enforcement, module gating, and test coverage.

---

## 1. Existing Repository Audit

### 1.1 Existing Frontend Routes (`apps/web/src/app`)

| Route | File | Purpose | Current State |
|---|---|---|---|
| `/` | `src/app/page.tsx` | Public marketing homepage | Single-column header + basic architecture matrix + 3-tab pillar box; lacks full product showcase, module previews, onboarding walkthrough, AI capability clarity, integrations showcase, pricing structure, and comprehensive footer. |
| `/login` | `src/app/login/page.tsx` | User authentication | Functional centered card with cookie/token session login (`POST /api/v1/auth/login`). |
| `/register` | `src/app/register/page.tsx` | Account creation | Functional centered card (`POST /api/v1/auth/register`) routing to `/onboarding`. |
| `/onboarding` | `src/app/onboarding/page.tsx` | Workspace creation & invite accept | Functional form (`POST /api/v1/organizations`, `POST /api/v1/invitations/accept`) with module selection checkboxes. |
| `/app` | `src/app/app/page.tsx` | Workspace Overview | Functional role-aware cross-module dashboard consuming `/dashboard/summary`, `/modules`, `/notifications`, `/audit-events`, `/integrations`, `/ai/status`; visually flat rectangular boxes, no trend visualization, broken link to `/app/notifications`. |
| `/app/crm` | `src/app/app/crm/page.tsx` | CRM workspace | Pipeline Kanban, Leads, Deals, Contacts, Companies tables + create dialogs. |
| `/app/crm/leads/[leadId]` | `src/app/app/crm/leads/[leadId]/page.tsx` | Lead detail | Lead metadata, idempotent ERP customer conversion, shared follow-up tasks, interaction history. |
| `/app/crm/deals/[dealId]` | `src/app/app/crm/deals/[dealId]/page.tsx` | Deal detail | Stage selector, value/outcome summary, follow-up tasks, sales interactions. |
| `/app/erp` | `src/app/app/erp/page.tsx` | ERP Core workspace | Products, Customers, Vendors, Sales, Purchases, Departments tabs + stock adjustment ledger dialog. |
| `/app/finance` | `src/app/app/finance/page.tsx` | Finance workspace | Summary strip, basic CSS monthly trend bars, Invoices & Income/Expenses tabs, CSV export, transaction & multi-line invoice dialogs. |
| `/app/finance/invoices/[invoiceId]` | `src/app/app/finance/invoices/[invoiceId]/page.tsx` | Invoice detail | Line items, payment recording (`POST .../payments`), voiding (`POST .../void`), PDF download. |
| `/app/projects` | `src/app/app/projects/page.tsx` | Projects list | Summary cards, status/search filter, server-derived progress bars, project creation dialog. |
| `/app/projects/[projectId]` | `src/app/app/projects/[projectId]/page.tsx` | Project workspace | Derived progress bar, milestones toggle/create, linked shared tasks, members, discussion, activity history. |
| `/app/tasks` | `src/app/app/tasks/page.tsx` | Shared Tasks workspace | Summary strip, view tabs (`all`/`my`/`team`/`overdue`/`completed`), List & Kanban switch, labels, task dialog. |
| `/app/tasks/[taskId]` | `src/app/app/tasks/[taskId]/page.tsx` | Task detail | Edit form, comments, blocking dependencies, activity timeline, delete confirmation. |
| `/app/ai` | `src/app/app/ai/page.tsx` | AI Business Assistant | SSE streaming chat, collection RAG scope, conversation history, verified citations, inline approval proposals. |
| `/app/ai/knowledge` | `src/app/app/ai/knowledge/page.tsx` | AI Knowledge Base | Document upload (`.pdf`, `.docx`, `.md`, `.txt`), collections, semantic retrieval tester, reprocess/delete. |
| `/app/ai/knowledge/[sourceId]` | `src/app/app/ai/knowledge/[sourceId]/page.tsx` | Document detail | Processing diagnostics, embedding metadata, chunk inspector. |
| `/app/ai/actions` | `src/app/app/ai/actions/page.tsx` | AI Action Approvals | Filterable approval queue (`pending`, `approved_executed`, `rejected`, `expired`, `failed`) with SHA-256 bound args. |
| `/app/ai/usage` | `src/app/app/ai/usage/page.tsx` | AI Usage & Quotas | Days selector (`7d`, `30d`, `90d`), token/request/cost summary, provider/feature breakdowns, quota policy form, execution ledger. |
| `/app/modules` | `src/app/app/modules/page.tsx` | Module registry | Enable/disable modules with prerequisite checks and disable confirmation dialog. |
| `/app/modules/[moduleCode]` | `src/app/app/modules/[moduleCode]/page.tsx` | Generic business records | Foundation record ledger (`/records`). |
| `/app/team` | `src/app/app/team/page.tsx` | Team & Invitations | Invite generation with token display, member role updates, invitations list. |
| `/app/roles` | `src/app/app/roles/page.tsx` | Roles & RBAC | System + custom roles permission matrix and custom role builder. |
| `/app/audit` | `src/app/app/audit/page.tsx` | Audit Trail | Filterable paginated immutable security/operations event ledger. |
| `/app/integrations` | `src/app/app/integrations/page.tsx` | Integrations & AI | Honest connector readiness (`email_smtp`, `calendar_google`, `whatsapp_business`, `mcp_gateway`), AI adapter status, quick knowledge registration. |
| *Missing Routes to Add* | `/app/settings`, `/app/notifications` | Workspace Settings & Inbox | `PATCH /api/v1/organizations/{org_id}` (`org.update`) had no UI page; `/app/notifications` was linked from Overview without an implemented page. |

### 1.2 Shared Components & Current Design System

- **UI Primitives (`apps/web/src/components/ui/`):**
  - `NbosMark` (`nbos-mark.tsx`): Minimal `N`-in-box SVG mark. Will be refined into an authentic architectural NBOS geometric mark + lockup wordmark component (`NbosWordmark`) while keeping `NbosMark` backwards-compatible.
  - `Button` (`button.tsx`): Supports `primary`, `secondary`, `ghost`, `danger` and `sm`, `md`, `lg` with `loading` + `aria-busy`. Preserved and upgraded with refined radii, subtle elevation/borders, and crisp hover transitions.
  - `Badge` (`badge.tsx`): Tones `neutral`, `accent`, `success`, `warning`, `danger`. Preserved and upgraded with crisp dot/pill options.
  - `DataTable` (`data-table.tsx`): Desktop `<table>` + mobile stacked rows + `LoadingState`/`EmptyState`/`ErrorState` handling. Preserved and upgraded visually (clean rounded surface framing, subtle row hover, responsive mobile polish).
  - `Dialog` (`dialog.tsx`): `role="dialog"`, `aria-modal="true"`, Escape handling. Enhanced with cleaner backdrop, smooth transition, and optional `size` (`md`, `lg`, `xl`) for richer modal forms like invoice creation.
  - `FormField`, `Input`, `Select`, `Textarea` (`form-field.tsx`): Label association, `role="alert"` errors, focus ring. Refined surface/radius/focus styling.
  - `LoadingState`, `EmptyState`, `ErrorState` (`state-view.tsx`): Unified states preserved and polished.
- **Shell & Sub-navigation (`apps/web/src/components/`):**
  - `AppShell` (`shell/app-shell.tsx`): Currently uses a light 240px sidebar and light header. Redesigned into the signature dark-graphite OS shell (`#121317` frame + sidebar) enclosing an elevated light workspace canvas (`#FAF9F6` / `#FFFFFF`), compact top bar with workspace search jump, notifications popover, theme toggle, and user profile menu.
  - `AISubNav` (`ai/ai-subnav.tsx`): Refined segmented pill navigation across AI Assistant, Knowledge Base, Action Approvals, Usage & Quotas, and Provider Status.
- **New Reusable Primitives to Introduce (`apps/web/src/components/`):**
  - `ui/stat-card.tsx` (`MetricStrip`, `TintedMetricCard`): Reusable structured KPI cards with restrained tinted surface variants (ice-blue, sage-grey, warm-linen, neutral) and tabular numerals.
  - `ui/trend-chart.tsx` (`AreaTrendChart`, `BarComparisonChart`): Pure, accessible, responsive SVG data visualizations with interactive hover/focus point tooltips—zero external heavy chart bundle dependencies.
  - `ui/section-tabs.tsx`: Unified accessible segmented tab bar replacing duplicated inline tab buttons across CRM, ERP, Finance, and Tasks.
  - `ui/page-panel.tsx`: Consistent panel/card container with crisp border hierarchy.
  - `marketing/*`: Modular public marketing components (`MarketingHeader`, `HeroPreviewComposition`, `ConnectedSystemSection`, `ModuleShowcaseSection`, `OnboardingJourneySection`, `AISection`, `IntegrationsSection`, `PricingSection`, `MarketingFooter`).

### 1.3 Backend API Contracts Verified

All frontend data flows map 1:1 to FastAPI v1 endpoints (`/api/v1`):
- **Auth & Org:** `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/me`, `/organizations` (`POST`, `GET /{org_id}`, `PATCH /{org_id}`, `POST /{org_id}/switch`), `/permissions`, `/organizations/{org_id}/roles`, `/members`, `/invitations`, `/invitations/accept`, `/modules`, `/audit-events`, `/notifications`, `/integrations`, `/records`.
- **Dashboard:** `GET /organizations/{org_id}/dashboard/summary` (returns role- & module-gated `tasks`, `erp`, `crm`, `finance`, `projects` summaries with optional `date_from`/`date_to`).
- **CRM (`crm`):** `/crm/pipeline`, `/crm/analytics`, `/crm/companies`, `/crm/contacts`, `/crm/leads` (+ `/{lead_id}`, `/{lead_id}/convert`), `/crm/deals` (+ `/{deal_id}`), `/crm/{entity_type}/{entity_id}/interactions`, `/crm/{entity_type}/{entity_id}/tasks`.
- **ERP Core (`erp_core`):** `/erp/summary`, `/erp/departments`, `/erp/products` (+ `/{product_id}/adjust-stock`, `/movements`), `/erp/customers`, `/erp/vendors`, `/erp/sales`, `/erp/purchases`.
- **Finance (`finance`):** `/finance/summary` (includes `monthly_trends`), `/finance/categories`, `/finance/transactions`, `/finance/export/transactions.csv`, `/finance/invoices` (+ `/{invoice_id}`, `/issue`, `/void`, `/payments`, `/pdf`).
- **Projects (`projects`):** `/projects` (+ `/{project_id}`, `/members`, `/milestones`, `/tasks`, `/comments`).
- **Tasks (`tasks`):** `/tasks` (+ `/labels`, `/{task_id}`, `/comments`, `/dependencies`).
- **AI Intelligence (`ai_assistant`):** `/ai/status`, `/ai/collections`, `/ai/knowledge` (+ `/upload`, `/{source_id}`, `/reprocess`), `/ai/rag/search`, `/ai/conversations` (+ `/{conversation_id}`), `/ai/assistant/chat/stream`, `/ai/actions` (+ `/{proposal_id}/approve`, `/reject`), `/ai/executions`, `/ai/usage`, `/ai/policy`.

---

## 2. Design Language & Reference Translation

### 2.1 Reference Synthesis
- **From Reference Image 1 (Editorial Marketing Composition):**
  - Spacious warm-white / off-white grounds (`#F9F8F5` / `#FFFFFF`), bold high-contrast geometric headline typography with tight tracking (`-0.035em`), generous vertical pacing, subtle architectural directional line accents, and an asymmetric hero split pairing clear left-column positioning with an overlapping, multi-layered product interface composition on the right.
  - Zero crypto/NFT imagery or fabricated vanity stats; instead, factual architecture metrics (`6` Modules, `34` RBAC Permissions, `100%` Tenant-Isolated) and authentic previews of CRM, Finance, Tasks, Projects, and AI.
- **From Reference Image 2 (Application OS Shell & Dashboard):**
  - Dark graphite outer frame and left sidebar (`#121317`) holding a crisp warm-ivory brand emblem at top, clean monochrome icon+label navigation, and a light rounded inner workspace sheet (`#FAF9F6` / `#FFFFFF`) with compact top bar (page breadcrumb/title, quick search, notifications, theme toggle, user profile chip).
  - Asymmetric dashboard composition: prominent soft ice-blue financial/operational overview panel (`#EEF4FB`) with interactive SVG trend chart and dark pill tooltip; 3 clean soft-tinted multi-module summary cards (`#EEF4FB`, `#EEF5F1`, `#F6F2E9`); clean hairline operational list/table; and a high-contrast dark obsidian (`#121317`) AI & Platform Readiness card.

### 2.2 Visual Token System (`apps/web/src/app/globals.css`)
- **Typography:**
  - `--nbos-font-sans`: `Manrope` (`400`, `500`, `600`, `700`, `800`) via `next/font/google`
  - `--nbos-font-mono`: `IBM Plex Mono` (`400`, `500`) via `next/font/google` with `tabular-nums`
- **Palette:**
  - Warm Canvas: `#F8F7F4` (Light) / `#0C0D10` (Dark)
  - Primary Surface: `#FFFFFF` (Light) / `#14161B` (Dark)
  - Secondary / Soft Blue-Grey Surface: `#EFF3FA` / `#F2F1EC`
  - Dark OS Frame / Sidebar: `#121317`
  - Ink Primary: `#111318` (Light) / `#F3F2EE` (Dark)
  - Accent (Restrained Cobalt): `#1E40AF` / `#2563EB` (`--nbos-accent`), `#EAF0FC` (`--nbos-accent-tint`)
  - Muted Semantic Status: Success `#166534`, Warning `#9A5B0C`, Danger `#B42318`
- **Radii Scale:**
  - Controls/Inputs/Badges: `6px` (`--nbos-radius-sm`)
  - Cards/Panels/Dialogs: `10px` (`--nbos-radius-md`)
  - Feature Frames / OS Inner Workspace Shell: `18px` (`--nbos-radius-lg` / `20px`)

---

## 3. Implementation Sequence

1. **Design Tokens, Fonts & Brand Identity (`layout.tsx`, `globals.css`, `nbos-mark.tsx`)**
   - Load `Manrope` and `IBM Plex Mono`, refine `globals.css` three-layer tokens (including OS frame, soft-tinted surfaces, and restrained motion utilities respecting `prefers-reduced-motion`).
   - Redesign `NbosMark` geometric mark + export `NbosWordmark` lockup.
2. **Core UI Primitives & New Reusable Visualizations (`components/ui/*`)**
   - Upgrade `Button`, `Badge`, `DataTable`, `Dialog`, `FormField`/`Input`/`Select`/`Textarea`, `StateView`.
   - Create `MetricCard`, `SectionTabs`, `AreaTrendChart` (interactive SVG trend chart with hover tooltip), and `CommandSearch`.
3. **Public Marketing Website & Auth/Onboarding Experience (`/`, `/login`, `/register`, `/onboarding`)**
   - Build modular marketing sections covering all requirements (Navigation with dropdowns, Asymmetric Hero with interactive layered NBOS product preview, Connected System diagram, per-module visual showcase, 5-step onboarding journey, AI implemented vs roadmap section, honest Integrations showcase, configurable Pricing without invented figures, and complete Footer).
   - Upgrade `/login`, `/register`, and `/onboarding` with cohesive two-column architectural layout while preserving every form label, ID, and validation rule.
4. **Application Shell & New Core Routes (`components/shell/app-shell.tsx`, `/app/settings`, `/app/notifications`)**
   - Implement the Ref 2-inspired dark obsidian frame + sidebar (with desktop collapse rail + mobile drawer + workspace switcher + strict RBAC/module filtering) cradling the light workspace sheet with search jump, notifications popover, theme switch, and user profile menu.
   - Build `/app/settings` (`org.read` / `org.update` backed by `PATCH /organizations/{org_id}` + governance navigation) and `/app/notifications` inbox.
5. **Module Workspaces Redesign (`/app` through `/app/integrations`)**
   - Upgrade Overview Dashboard (`/app`), CRM (`/app/crm`, leads, deals), ERP (`/app/erp`), Finance (`/app/finance`, invoices), Projects (`/app/projects`, project detail), Tasks (`/app/tasks`, task detail), AI Intelligence (`/app/ai`, knowledge, actions, usage), and Governance (`/app/modules`, `/team`, `/roles`, `/audit`, `/integrations`).
   - Preserve every test selector, ID, button text, and API call contract.
6. **Quality Assurance, Testing & Visual Inspection**
   - Run ESLint, TypeScript `tsc --noEmit`, Vitest unit/component tests (expanding coverage for new components/routes), and Next.js production build.
   - Boot live FastAPI + Next.js locally, exercise routes and interactions in headless Chromium via Playwright across desktop (`1440×900`), tablet (`768×1024`), and mobile (`375×812`) viewports, check zero console/network errors, inspect all captured screenshots, and refine any visual defects before final report.
