# NBOS Design System

## 1. Visual Identity & Aesthetic Direction

Because the exact Artistix design reference URL has not yet been provided, NBOS Version 1 establishes an original visual identity grounded in **Architectural Ledger & Precision Business Systems**. When an Artistix URL is provided later, its typographic cadence, layout proportions, and interaction polish can refine these tokens without copying external brand assets or compromising NBOS clarity.

**Anti-Slop Principles Enforced:**
- No purple/cyan SaaS gradients, floating radial blur blobs, or decorative neon glows.
- No low-contrast frosted glassmorphism.
- Architectural `1px` hairline divisions (`--nbos-border-subtle`, `--nbos-border-strong`) and restrained radii (`4px–8px`) instead of repetitive rounded card grids.
- Real tabular data, real empty/loading/error states, and zero fake statistics.

## 2. Color Token System (`apps/web/src/app/globals.css`)

| Semantic Token | Light Value | Dark Value | Usage |
|---|---|---|---|
| `--nbos-bg-canvas` | `#F6F5F1` | `#0C0D0C` | Primary page canvas |
| `--nbos-surface-1` | `#FFFFFF` | `#141614` | Primary cards, sheets, tables, sidebar |
| `--nbos-surface-2` | `#EEEDE7` | `#1B1D1B` | Table headers, inset summaries, hover rows |
| `--nbos-ink-primary` | `#111210` | `#F2F1EC` | Headings, primary table values |
| `--nbos-ink-secondary` | `#4A4C46` | `#B9B8B0` | Body copy, form labels |
| `--nbos-ink-muted` | `#70726B` | `#86857D` | Metadata, hints, timestamps |
| `--nbos-accent` | `#1B3B6F` | `#7DA6E8` | Primary actions, active navigation |
| `--nbos-success` | `#1B6543` | `#54B887` | Enabled state, success outcomes |
| `--nbos-warning` | `#8F5B0D` | `#E0A74A` | Unconfigured providers, pending states |
| `--nbos-danger` | `#A12622` | `#E47470` | Destructive actions, errors, denied events |

## 3. Typography & Hierarchy

- **UI & Editorial Sans:** `IBM Plex Sans` (`--font-ibm-plex-sans`) loaded via `next/font/google`.
- **Technical & Tabular Monospace:** `IBM Plex Mono` (`--font-ibm-plex-mono`) for slugs, action codes, timestamps, and IDs with `font-variant-numeric: tabular-nums`.
- **Tracking:** Tight negative tracking (`-0.03em` hero, `-0.02em` headings); uppercase `0.05em–0.08em` tracking for small table headers and micro-labels.

## 4. Core Component Primitives (`apps/web/src/components/ui/`)

- `Button`: `primary`, `secondary`, `ghost`, `danger`; `sm`, `md`, `lg`; explicit `aria-busy` loading state.
- `FormField`, `Input`, `Select`, `Textarea`: Accessible label association, `role="alert"` error messaging, clear focus rings (`--nbos-focus-ring`).
- `Badge`: Semantic status pills (`neutral`, `accent`, `success`, `warning`, `danger`).
- `DataTable`: Semantic desktop `<table>` layout that adapts into stacked key-value rows on `< 768px` mobile screens, with unified `LoadingState`, `EmptyState`, and `ErrorState`.
- `Dialog`: Accessible modal dialog (`role="dialog"`, `aria-modal="true"`, Escape-key dismissal).
- `AppShell`: 240px desktop sidebar + mobile drawer, organization switcher, permission- & module-filtered navigation, notification popover, and theme toggle.

## 5. Accessibility & Motion

- All interactive controls implement keyboard focus rings via `.nbos-focusable:focus-visible`.
- Global `@media (prefers-reduced-motion: reduce)` disables transitions and spinners cleanly.
