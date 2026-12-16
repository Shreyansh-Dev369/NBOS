# NBOS Design System

## 1. Visual Identity & Aesthetic Direction

NBOS (Narayana Business Operating Systems) establishes a cohesive international business-operating-system identity:

- **Marketing Site (`/`):** Editorial warm-white paper canvas, confident oversized `Manrope` typography, asymmetric hero layout with layered multi-module previews, interactive connected-system diagram, dedicated module showcases, honest AI & integration readiness boundaries, and configurable plans.
- **Application Shell (`/app/**`):** High-contrast architectural framing combining a dark obsidian-graphite navigation shell (`--nbos-shell-bg`) with a bright rounded primary workspace canvas (`--nbos-bg-canvas` / `--nbos-surface-1`) and soft curated surface tints (`--nbos-tint-ice`, `--nbos-tint-sage`, `--nbos-tint-sand`, `--nbos-tint-slate`).

**Anti-Slop Principles Enforced:**
- No purple/cyan SaaS gradients, floating radial blur blobs, or decorative neon glows.
- No low-contrast frosted glassmorphism or repeated identical metric card grids.
- Real database-backed tabular data, real SVG time-series charts with interactive point inspection, real empty/loading/error states, and zero fabricated statistics or testimonials.

## 2. Color Token System (`apps/web/src/app/globals.css`)

| Semantic Token | Light Value | Dark Value | Usage |
|---|---|---|---|
| `--nbos-bg-canvas` | `#F8F7F4` | `#0B0C0F` | Primary workspace & page canvas |
| `--nbos-surface-1` | `#FFFFFF` | `#14161B` | Elevated panels, tables, dialogs, cards |
| `--nbos-surface-2` | `#F1EFE9` | `#1B1E25` | Segmented tab rails, subtle table headers |
| `--nbos-shell-bg` | `#121317` | `#08090B` | Dark graphite OS frame, sidebar & spotlight cards |
| `--nbos-tint-ice` | `#EEF4FB` | `#162032` | Primary overview / financial trend surface |
| `--nbos-tint-sage` | `#EDF5F0` | `#14241C` | Delivery & positive metric surface |
| `--nbos-tint-sand` | `#F7F3E8` | `#231E14` | Attention & operational cue surface |
| `--nbos-ink-primary` | `#111318` | `#F2F1EC` | Headings, primary values |
| `--nbos-ink-secondary` | `#464B56` | `#B9BCC6` | Body copy, form labels |
| `--nbos-ink-muted` | `#6C727F` | `#888E9B` | Metadata, hints, timestamps |
| `--nbos-accent` | `#1D4ED8` | `#60A5FA` | Primary actions, active navigation, chart stroke |
| `--nbos-success` | `#166534` | `#4ADE80` | Enabled state, paid/won outcomes |
| `--nbos-warning` | `#92570A` | `#F5B95B` | Unconfigured providers, pending states, overdue alerts |
| `--nbos-danger` | `#B42318` | `#F87171` | Destructive actions, errors, denied events |

## 3. Typography & Hierarchy

- **UI & Editorial Display Sans:** `Manrope` (`--font-manrope`, weights `400`, `500`, `600`, `700`, `800`) loaded via `next/font/google`.
- **Technical & Tabular Monospace:** `IBM Plex Mono` (`--font-ibm-plex-mono`, weights `400`, `500`) for slugs, SKUs, invoice numbers, action codes, timestamps, and numeric figures with `font-variant-numeric: tabular-nums`.

## 4. Core Component Primitives (`apps/web/src/components/`)

- `NbosMark` & `NbosWordmark`: Geometric architectural brand mark and lockup.
- `Button`: `primary`, `dark`, `secondary`, `ghost`, `danger`; `sm`, `md`, `lg`; explicit `aria-busy` loading state.
- `FormField`, `Input`, `Select`, `Textarea`: Accessible label association, `role="alert"` error messaging, clear focus rings (`--nbos-focus-ring`).
- `Badge`: Semantic status pills (`neutral`, `accent`, `success`, `warning`, `danger`).
- `DataTable`: Semantic desktop `<table>` layout adapting cleanly to stacked mobile cards on `< 768px`, with unified `LoadingState`, `EmptyState`, and `ErrorState`.
- `Dialog`: Accessible modal dialog (`role="dialog"`, `aria-modal="true"`, Escape-key dismissal, `md` / `lg` widths).
- `MetricStrip`, `TintedMetricCard`, `PagePanel`, `SectionTabs`, `AreaTrendChart`: Reusable dashboard and module primitives.
- `AppShell`: Dark obsidian frame & collapsible desktop sidebar (`236px` / `74px` rail) + mobile drawer, workspace switcher, `⌘K` quick route search, notification popover, theme toggle, user profile menu, and strict permission/module route filtering.

## 5. Accessibility & Motion

- All interactive controls implement keyboard focus rings via `.nbos-focusable:focus-visible`.
- Global `@media (prefers-reduced-motion: reduce)` disables transitions, entrance animations, and spinners cleanly.
