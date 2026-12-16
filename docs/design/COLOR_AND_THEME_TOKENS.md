# NBOS Color & Theme Tokens

**Document:** `docs/design/COLOR_AND_THEME_TOKENS.md`  
**Implementation Files:** `apps/web/src/styles/tokens.css`, `apps/web/src/styles/themes.css`, `apps/web/src/lib/theme-context.tsx`, `apps/web/src/app/layout.tsx`

---

## 1. Three-Tier Architecture

1. **Tier 1 (Architectural Geometry & Sizing — `tokens.css`):** Spacing (`--nbos-space-*`), container widths (`--nbos-container-*`), sidebar/header metrics, radius hierarchy, border widths, and z-index layers.
2. **Tier 2 (Semantic Theme Roles — `themes.css`):** Contextual color aliases mapped cleanly across Light (`:root`) and Dark (`[data-theme="dark"]`). Components consume Tier 2 variables rather than raw hex literals.
3. **Tier 3 (Control Sizing — `tokens.css`):** Standard interactive control heights (`--nbos-control-sm: 32px`, `--nbos-control-md: 36px`, `--nbos-control-lg: 44px`).

---

## 2. Complete Semantic Token Specification

### 2.1 Backgrounds, Surfaces & Chrome
| Token | Light Theme | Dark Theme | Purpose |
|---|---|---|---|
| `--nbos-bg-canvas` | `#F8F7F4` | `#0B0C0F` | Primary page & workspace canvas |
| `--nbos-bg-secondary` | `#F1EFE9` | `#111318` | Subtle alternating sections & backdrops |
| `--nbos-surface-1` | `#FFFFFF` | `#14161B` | Cards, panels, tables, modal interiors |
| `--nbos-surface-2` | `#F1EFE9` | `#1B1E25` | Tab rails, table headers, subtle containers |
| `--nbos-surface-sunken` | `#E8E5DC` | `#090A0D` | Recessed wells & dividers |
| `--nbos-surface-elevated` | `#FFFFFF` | `#1C1F27` | Floating overlays & active popovers |
| `--nbos-shell-bg` | `#121317` | `#08090B` | Obsidian outer OS frame, sidebar & dark spotlight cards |
| `--nbos-shell-elevated` | `#1C1E25` | `#16181F` | Workspace switcher & button chrome on sidebar |
| `--nbos-shell-border` | `#272A33` | `#232630` | Sidebar rules and hairline dividers |
| `--nbos-shell-hover` | `#1E212A` | `#191C24` | Sidebar nav hover background |
| `--nbos-shell-active` | `#252934` | `#20242E` | Active sidebar navigation fill |
| `--nbos-shell-ink` | `#F4F2EC` | `#F3F1EB` | Primary text inside dark OS chrome |
| `--nbos-shell-muted` | `#989CA8` | `#9399A8` | Secondary labels & icons on dark OS chrome |

### 2.2 Typography, Borders & Interaction States
| Token | Light Theme | Dark Theme | Purpose |
|---|---|---|---|
| `--nbos-ink-primary` | `#111318` | `#F2F1EC` | Headings, table primaries, KPI numbers |
| `--nbos-ink-secondary` | `#464B56` | `#C1C5CF` | Paragraphs, labels, form controls |
| `--nbos-ink-muted` | `#656B78` | `#9197A5` | Supporting hints, timestamps, captions |
| `--nbos-ink-disabled` | `#8F95A3` | `#646A78` | Disabled text labels |
| `--nbos-border-subtle` | `#E5E2DA` | `#252831` | Card & list hairline borders |
| `--nbos-border-strong` | `#C6C1B5` | `#393F4D` | Form inputs, primary container frames |
| `--nbos-divider` | `#EAE7DF` | `#22252E` | Horizontal & vertical structural separators |
| `--nbos-hover-bg` | `#F3F1EB` | `#1F232C` | Standard list row, menu & ghost hover |
| `--nbos-active-bg` | `#EBE7DD` | `#272C37` | Pressed button or active state |
| `--nbos-selected-bg` | `#EAF0FC` | `#17253E` | Selected command item, active radio option |
| `--nbos-selected-border` | `#93C5FD` | `#3B82F6` | Active selection perimeter |
| `--nbos-disabled-bg` | `#EFEDE7` | `#171920` | Disabled input surface |
| `--nbos-disabled-border` | `#DDD9CF` | `#262933` | Disabled input border |

### 2.3 Brand Accents, Semantic Status & Dashboard Tints
| Token | Light Theme | Dark Theme | Purpose |
|---|---|---|---|
| `--nbos-accent` | `#1D4ED8` | `#60A5FA` | Primary actions, active border cues, focus rings |
| `--nbos-accent-hover` | `#1E40AF` | `#93C5FD` | Hover state for primary buttons |
| `--nbos-accent-contrast` | `#FFFFFF` | `#0B111D` | High-contrast label on `--nbos-accent` fills |
| `--nbos-accent-secondary` | `#334155` | `#94A3B8` | Supporting analytical slate accent |
| `--nbos-info` / `-tint` | `#1D4ED8` / `#EAF0FC` | `#60A5FA` / `#17253E` | Informational status cues |
| `--nbos-success` / `-tint` | `#166534` / `#EBF7EF` | `#4ADE80` / `#13281D` | Paid invoices, won deals, connected state |
| `--nbos-warning` / `-tint` | `#92570A` / `#FCF4E3` | `#F5B95B` / `#2B2110` | Pending approval, unconfigured LLM, overdue cue |
| `--nbos-danger` / `-tint` | `#B42318` / `#FDEDEC` | `#F87171` / `#2E1516` | Validation errors, voided records, denied events |
| `--nbos-tint-ice` / `-border` | `#EEF4FB` / `#D5E3F6` | `#162032` / `#243550` | Analytical trend overview container |
| `--nbos-tint-sage` / `-border` | `#EDF5F0` / `#D3E7DA` | `#14241C` / `#213D2E` | Delivery / project KPI metric surface |
| `--nbos-tint-sand` / `-border` | `#F7F3E8` / `#E7DEC8` | `#231E14` / `#3B3220` | Attention / task backlog metric surface |
| `--nbos-tint-slate` / `-border` | `#EFF1F6` / `#DBE0EB` | `#191D27` / `#282E3D` | Pipeline & CRM summary metric card |

---

## 3. Theme Switching & Zero-Flash Persistence

- `ThemeProvider` helper (`apps/web/src/lib/theme-context.tsx`) exposes `useTheme()` (`theme`, `setTheme`, `toggleTheme`) synced via `useSyncExternalStore` over `localStorage` (`nbos-theme`) and cross-tab `storage` + `nbos-theme-change` events.
- `apps/web/src/app/layout.tsx` includes a synchronous inline pre-paint script reading `localStorage.getItem('nbos-theme')` and applying `data-theme` to `<html>` (`suppressHydrationWarning`) prior to hydration, eliminating light/dark theme flashing on reload.
- Live automated Playwright contrast verification measured:
  - **Light theme:** Primary heading vs canvas contrast `17.34:1`; Primary CTA text vs cobalt accent `6.7:1`.
  - **Dark theme:** Primary heading vs dark canvas contrast `17.29:1`; Primary CTA text vs sky-cobalt accent `7.43:1`.
