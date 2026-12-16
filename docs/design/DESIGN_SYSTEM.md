# NBOS Design System Architecture

**Document:** `docs/design/DESIGN_SYSTEM.md`  
**Brand:** NBOS — Narayana Business Operating Systems  
**Creative Concept:** **Modern Business Architecture**  
**Philosophy:** *Your business. Your modules. Your operating system.*

---

## 1. Two Coherent Visual Environments

NBOS connects two deliberately tuned experiences through one unified brand, typographic, and semantic token grammar:

1. **Environment A — Public Marketing (`/`):** Editorial warm-paper ground, expressive `Manrope` display scale, asymmetric composition, generous breathing room, and layered product windows demonstrating real capabilities cleanly.
2. **Environment B — Authenticated Application (`/app/**`):** High-contrast obsidian sidebar frame cradling a calm rounded workspace canvas (`#F8F7F4` light / `#0B0C0F` dark), structured dense tables and Kanban boards, curated soft status tints, tabular numeric alignment, and strict RBAC/module-scoped navigation.

---

## 2. Permanent Creative Principles

1. **Clarity before decoration** — Structure comes from hierarchy, alignment, and crisp `1px` hairlines, never decorative blur or arbitrary gradients.
2. **Modular unity on a single architectural spine** — Every module shares identical form, table, navigation, status, and numeric formatting primitives.
3. **Financial & tabular accuracy** — Numeric figures enforce `tabular-nums lining-nums` and are backed strictly by server data.
4. **Two intentional environments, one identity** — Marketing communicates vision effortlessly; Workspace accelerates execution without friction.
5. **Restrained color economy** — Saturated cobalt (`#1D4ED8` / `#60A5FA` dark) anchors primary calls to action; status colors signify real state only.
6. **Earned, reduced-motion-safe feedback** — Transitions orient focus changes and collapse cleanly under `prefers-reduced-motion`.
7. **Accessibility & keyboard-first ergonomics** — Dual-ring focus boundaries, `⌘K` Command Menu navigation, ARIA modal focus trapping, and verified WCAG AA contrast.
8. **Honest product representation** — Unconfigured AI adapters and disconnected integrations surface explicit diagnostic states rather than mock visuals.

---

## 3. Repository Architecture (`apps/web/src`)

- **Token & Style Layers (`apps/web/src/styles/`):**
  - `tokens.css` — Spacing scale (`4px` grid), layout dimensions, corner radius hierarchy, border widths, z-index tiers, control sizing.
  - `themes.css` — Calibrated Light (`:root`) and Dark (`[data-theme="dark"]`) semantic color tokens.
  - `typography.css` — Modular `Manrope` + `IBM Plex Mono` type scale and utility helpers.
  - `motion.css` — Durations, easing curves, keyframe feedback, and reduced-motion reset.
  - Imported globally in `apps/web/src/app/globals.css`.
- **Brand System (`apps/web/src/components/brand/` & `apps/web/public/brand/`):** Static SVGs, `icon.svg` favicon, `NbosMark`, `NbosWordmark`, and `BrandBadge`.
- **UI Primitives (`apps/web/src/components/ui/`):** Foundation, Form, Navigation, Data, and Overlay primitives re-exported via `components/ui/index.ts`.
- **Layout Primitives (`apps/web/src/components/layout/`):** `LayoutContainer`, `WorkspacePageHeader`, paired with `components/shell/app-shell.tsx`.
- **Product Foundations (`apps/web/src/components/product/`):** Domain-aligned `ModuleNavItem`, `OrganizationSwitcher`, `ModuleStatusIndicator`, `BusinessMetric`, `ActivityEntry`, `AiMessageContainer`, `SourceCitation`, `ApprovalStatus`.
- **Internal Inspector (`/app/design-system`):** Restricted authorized route (`org.update`, `modules.configure`, or `roles.manage`) rendering interactive Light/Dark specimens across every token and component.

---

## 4. Index of Design Documentation

- [`DESIGN_RESEARCH.md`](./DESIGN_RESEARCH.md) — Benchmark product analysis and visual reference translation.
- [`BRAND_IDENTITY.md`](./BRAND_IDENTITY.md) — Architectural Keystone N logo construction, variations, and clear space.
- [`COLOR_AND_THEME_TOKENS.md`](./COLOR_AND_THEME_TOKENS.md) — Full light/dark three-tier token inventory and verified contrast results.
- [`TYPOGRAPHY_GUIDELINES.md`](./TYPOGRAPHY_GUIDELINES.md) — `Manrope` + `IBM Plex Mono` scale, tracking, and tabular numeric standards.
- [`COMPONENT_GUIDELINES.md`](./COMPONENT_GUIDELINES.md) — Complete reusable UI, Layout, Brand, and Product primitive catalog.
- [`INTERACTION_AND_ACCESSIBILITY.md`](./INTERACTION_AND_ACCESSIBILITY.md) — Motion tokens, keyboard patterns, modal focus trapping, and WCAG 2.2 AA checks.
- [`RESPONSIVE_DESIGN_GUIDELINES.md`](./RESPONSIVE_DESIGN_GUIDELINES.md) — Breakpoints, shell transitions, mobile tables, and grid discipline.
