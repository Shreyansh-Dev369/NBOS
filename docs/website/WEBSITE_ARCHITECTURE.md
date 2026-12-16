# NBOS Public Website Architecture

## 1. Architectural Strategy

The NBOS public marketing website operates inside the Next.js 16 App Router (`apps/web/src/app/`) alongside the authenticated workspace (`/app/*`) and authentication flows (`/login`, `/register`, `/onboarding`), sharing the Prompt 01 design tokens (`src/styles/tokens.css`, `themes.css`, `typography.css`, `motion.css`), NBOS brand identity (`src/components/brand/`), and typography scale (`Manrope` + `IBM Plex Mono`).

Key architectural invariants:
- **Server-First Pages:** Every public route (`/`, `/platform`, `/modules`, `/modules/[slug]`, `/solutions`, `/pricing`, `/resources`, `/about`, `/contact`) renders as a React Server Component exporting page-specific Next.js `Metadata`. Interactive client subtrees load strictly at leaf boundaries (`MarketingHeader`, `ConnectedSystemSection`, `ModuleShowcaseSection`, `OnboardingJourneySection`, `AiAndIntegrationsSection`, `PricingFaqCtaSection`, `SolutionsExplorer`, `ResourcesExplorer`, `ContactForm`).
- **Centralized Content & Configuration:** Marketing navigation menus, footer navigation columns, module catalog records, pricing tiers/capability matrix, solution presets, and resource entries reside under `apps/web/src/data/marketing/` (`site-config.ts`, `modules-catalog.ts`, `solutions-data.ts`, `pricing-data.ts`, `resources-data.ts`).
- **Non-Destructive Coexistence with Authenticated App:** Public `/modules` and `/modules/[slug]` live independently from `/app/modules` and `/app/modules/[moduleCode]`. `AuthProvider` (`apps/web/src/lib/auth-context.tsx`) avoids spurious unauthenticated `/api/v1/auth/me` polling on public marketing paths when no `nbos_csrf_token=` cookie is present.

---

## 2. Route Map

| Route | Type | Source File | Responsibility |
| :--- | :--- | :--- | :--- |
| `/` | Static | `apps/web/src/app/page.tsx` | Primary marketing homepage (Sections A–N + JSON-LD structured data) |
| `/platform` | Static | `apps/web/src/app/platform/page.tsx` | Operating system model, module dependencies, RBAC, and verified security controls |
| `/modules` | Static | `apps/web/src/app/modules/page.tsx` | Complete directory across all 6 v1 modules with dedicated previews |
| `/modules/[slug]` | SSG (6 routes) | `apps/web/src/app/modules/[slug]/page.tsx` | Static-generated specifications for `crm`, `erp-core`, `finance`, `projects`, `tasks`, `ai-intelligence` |
| `/solutions` | Static | `apps/web/src/app/solutions/page.tsx` | Organization presets across startups, SMBs, agencies, growth, project orgs, and enterprise |
| `/pricing` | Static | `apps/web/src/app/pricing/page.tsx` | Configurable workspace plan architecture, capability comparison table, and FAQs |
| `/resources` | Static | `apps/web/src/app/resources/page.tsx` | Filterable product guides, playbooks, security notes, and v1-vs-Phase 4 boundaries |
| `/about` | Static | `apps/web/src/app/about/page.tsx` | NBOS product philosophy and communication transparency commitment |
| `/contact` | Static UI | `apps/web/src/app/contact/page.tsx` | Inquiry form wired cleanly to `POST /api/contact` |
| `/api/contact` | Dynamic API | `apps/web/src/app/api/contact/route.ts` | Server validation + `NBOS_CONTACT_WEBHOOK_URL` webhook forwarder (`503` unconfigured guard) |
| `/robots.txt` | Static Metadata | `apps/web/src/app/robots.ts` | Crawler policy blocking private `/app/` and `/onboarding/` routes |
| `/sitemap.xml` | Static Metadata | `apps/web/src/app/sitemap.ts` | Full public route inventory including all `/modules/[slug]` pages |

---

## 3. Shared Shell & Data Flow

1. `MarketingPageShell` (`src/components/marketing/marketing-shell.tsx`) provides `<MarketingHeader />`, `<main id="main-content">`, and `<MarketingFooter />`.
2. `MarketingHeader` (`src/components/marketing/marketing-header.tsx`) uses `usePathname()` to highlight active sections and stores pathname-scoped menu state so dropdowns and mobile drawers automatically reset across client navigation without `useEffect` cascading renders.
3. Inner pages pair `MarketingHeroBand` breadcrumbs and H1 framing directly with shared UI tokens (`--nbos-bg-canvas`, `--nbos-surface-1`, `--nbos-shell-bg`).
