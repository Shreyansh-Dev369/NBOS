# NBOS Public Website Component Guidelines

All marketing components live under `apps/web/src/components/marketing/` and inherit visual tokens directly from `src/styles/`. Raw hex codes are forbidden outside design token stylesheets (`themes.css`).

---

## 1. Layout & Shell Primitives

- **`MarketingPageShell` (`marketing-shell.tsx`):** Wraps `<MarketingHeader />`, `<main id="main-content" className="flex-1">`, and `<MarketingFooter />` in an accessible landmark flex column bounded by `min-h-screen bg-[var(--nbos-bg-canvas)]`.
- **`MarketingHeroBand` (`marketing-shell.tsx`):** Standardized header band for supporting pages with optional `<nav aria-label="Breadcrumb">`, uppercase `.nbos-label` eyebrow in `--nbos-accent`, `.nbos-display-lg` page `<h1>`, and responsive action cluster.
- **`MarketingHeader` (`marketing-header.tsx`):**
  - Renders `<NbosWordmark size={26} />` from `@/components/brand`.
  - Four interactive dropdown menus (`Platform`, `Modules`, `Solutions`, `Resources`) plus direct links (`Pricing`, `Sign in`, `Get started`).
  - Supports `Escape` dismissal, outside pointer click closing, ARIA attributes (`aria-expanded`, `aria-controls`), zero cascading `setState` effects, and an accessible mobile drawer below `lg` (`#mobile-marketing-drawer`).
- **`MarketingFooter` (`marketing-footer.tsx`):** Five-column directory rendered from `FOOTER_COLUMNS` (`Product`, `Modules`, `Solutions`, `Resources`, `Company & Contact`) with zero `href="#"` placeholders.

---

## 2. Product Preview Components (`previews/product-previews.tsx`)

Marketing interfaces rely on bespoke UI previews rather than generic stock illustrations:

| Component | Target Module / Role | Visual Anatomy |
| :--- | :--- | :--- |
| `HeroWorkspaceComposition` | Hero Overview + Multi-Module Depth | Obsidian shell frame (`--nbos-shell-bg`) + compact icon rail + alabaster Overview card (`Billed Ledger`, `Active Pipeline`, `Project Tasks`) + `z-10` floating `Finance · Server Ledger` (`INV-0018`) and `AI Governance Queue` cards |
| `CrmPipelinePreview` | CRM Showcase & `/modules/crm` | 3-stage interactive Kanban preview showing deal values and ERP Customer linkage tags |
| `ErpCatalogPreview` | ERP Core Showcase & `/modules/erp-core` | SKU table displaying physical/service inventory balances and low-threshold states |
| `FinanceLedgerPreview` | Finance Showcase & `/modules/finance` | Ledger table highlighting partial/paid settlements with `.nbos-num` tabular figures |
| `ProjectOverviewPreview` | Projects Showcase & `/modules/projects` | Derived completion progress bars per milestone paired with RBAC role note |
| `TaskBoardPreview` | Tasks Showcase & `/modules/tasks` | Shared execution queue illustrating blocker dependency rules (`DAG Dependency Guard`) |
| `AiAssistantPreview` | AI Showcase & `/modules/ai-intelligence` | Dark shell assistant window pairing user prompt, retrieved citations, and explicit `ai.approve` gate badge |
| `ModulePreviewBySlug` | Selector Helper | Exhaustive switch over `ModuleSlug` keeping Homepage Showcase and `/modules/[slug]` 100% DRY |

---

## 3. Section Modules & Exploratory Controls

- `HeroSection` (`hero-section.tsx`) — Two-column editorial hero with capability `<dl>` trust signals.
- `ProductIntroSection` (`product-intro-section.tsx`) — Asymmetric contrast explanation preserving `"One platform. Every business. Its own operating system."`.
- `ConnectedSystemSection` (`connected-system-section.tsx`) — Interactive 7-stage `role="tablist"` tracing `CRM Lead` → `ERP Customer` → `CRM Deal` → `Project Workspace` → `Shared Tasks` → `Finance Invoice` → `NBOS Intelligence`.
- `ModuleShowcaseSection` (`module-showcase-section.tsx`) — Tabbed showcase swapping copy specifications and `<ModulePreviewBySlug />`.
- `OnboardingJourneySection` (`onboarding-journey-section.tsx`) — 6-step configurable setup selector paired with an interactive dependency-validating module configurator (`tasks`/`erp_core` auto-resolution) plus Team & Access Governance section.
- `AiAndIntegrationsSection` (`ai-and-integrations-section.tsx`) — Interactive 5-prompt AI explorer + v1 vs Phase 4 comparison + Integrations verified-vs-planned panels + dark Security & Trust contrast band.
- `PricingFaqCtaSection` (`pricing-and-footer.tsx`) — Tier cards, 8-question accessible FAQ accordion, and dark Closing CTA band (`"Give your business one place to work."`).
- `SolutionsExplorer`, `ResourcesExplorer`, and `ContactForm` — Leaf client components supporting `/solutions`, `/resources`, and `/contact`.
