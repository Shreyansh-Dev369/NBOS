# NBOS Component Guidelines

**Document:** `docs/design/COMPONENT_GUIDELINES.md`  
**Barrels:** `apps/web/src/components/ui/index.ts`, `apps/web/src/components/brand/index.ts`, `apps/web/src/components/layout/index.ts`, `apps/web/src/components/product/index.ts`

---

## 1. Component Architecture Summary

Every shared component is authored in strict TypeScript (`tsconfig.json` `strict: true` + `noUncheckedIndexedAccess`), relies exclusively on semantic tokens from `styles/themes.css` / `tokens.css`, exposes keyboard and ARIA semantics, and avoids duplicated UI wrappers.

---

## 2. Foundation Primitives (`components/ui/`)

| Component | File | Key Props / Variants | Notes |
|---|---|---|---|
| **Button** | `button.tsx` | `variant`: `primary`, `dark`, `secondary`, `ghost`, `danger`; `size`: `sm` (`32px`), `md` (`36px`), `lg` (`44px`); `loading` | Sets `aria-busy` & prevents clicks while loading. |
| **IconButton** | `icon-button.tsx` | Requires `aria-label`; `variant`: `primary`, `dark`, `secondary`, `ghost`, `danger`; `size`: `sm`, `md`, `lg`; `loading` | Fixed square touch target for icon-only actions. |
| **AppLink** | `link.tsx` | `tone`: `accent`, `primary`, `muted` | Next `<Link>` with `.nbos-focusable`. |
| **Badge** | `badge.tsx` | `tone`: `neutral`, `accent`, `info`, `success`, `warning`, `danger` | Bordered pill using semantic status tints. |
| **Avatar** | `avatar.tsx` | `name`, `src`, `size`: `xs`..`lg`, `status`: `online`..`offline`, `inverted` | Automatic initials computation with optional live status indicator. |
| **Divider** | `divider.tsx` | `orientation`: `horizontal` \| `vertical`; optional `label` | `role="separator"` with hairline `--nbos-divider`. |
| **Tooltip** | `tooltip.tsx` | `content`, `side`: `top` \| `bottom` | Opens on hover & focus, closes on `Escape`. |
| **Skeleton / SkeletonCard** | `skeleton.tsx` | `className`, `rounded`: `xs`..`full`, `lines` | `.nbos-skeleton-pulse` halted under reduced motion. |
| **Spinner** | `spinner.tsx` | `size`: `xs`, `sm`, `md`, `lg`; `label` | Accessible `role="status"`. |
| **StatusIndicator** | `status-indicator.tsx` | `tone`: `connected`, `info`, `pending`, `warning`, `error`, `idle`; `label`; `mono` | Minimal high-clarity colored indicator dot + label. |
| **LoadingState / EmptyState / ErrorState** | `state-view.tsx` | Clear title, plain-language description, optional `action` / `onRetry` | Standard operational states across all pages and tables. |

---

## 3. Form Primitives (`components/ui/`)

- **`FormField` & `ValidationMessage` (`form-field.tsx`):** Associates `<label htmlFor>`, renders required `*`, displays `role="alert"` error or hint diagnostics.
- **`Input`, `Select`, `Textarea` (`form-field.tsx`):** Unified `h-9` (or `min-h-[88px]`) border controls with `invalid` (`aria-invalid="true"`) and disabled states.
- **`Checkbox`, `RadioGroup`, `Switch` (`selection-controls.tsx`):** Custom crisp styled controls backed by native `<input>` or `role="switch"`.
- **`DatePicker` (`date-picker.tsx`):** Styled monospace date input with calendar icon and accessible `"Clear date"` control.
- **`SearchField` (`search-field.tsx`):** Includes clear button and optional keyboard hint badge (`⌘K`, `/`).

---

## 4. Navigation & Layout Primitives (`components/ui/` & `components/layout/`)

- **`Breadcrumbs` (`breadcrumbs.tsx`):** `<nav aria-label="Breadcrumb">` with `aria-current="page"`.
- **`SectionTabs` (`section-tabs.tsx`):** Supports `variant="pill"` and `variant="underline"`, optional item counts, and full `ArrowRight` / `ArrowLeft` / `Home` / `End` keyboard tab switching.
- **`DropdownMenu` & `ContextMenu` (`dropdown.tsx`):** `role="menu"` / `role="menuitem"`, keyboard `ArrowDown` / `ArrowUp` navigation, outside click & `Escape` dismissal.
- **`LayoutContainer` & `WorkspacePageHeader` (`components/layout/workspace-frame.tsx`):** Shared width alignment (`marketing`, `workspace`, `narrow`) and page title/action header frame used inside `AppShell`.

---

## 5. Data Components (`components/ui/`)

- **`DataTable` (`data-table.tsx`):** Desktop `<table>` layout (`md:block`) adapting to clean stacked mobile cards (`md:hidden`) with integrated `LoadingState`, `ErrorState`, and `EmptyState`.
- **`DataTableToolbar` (`data-table-toolbar.tsx`):** Unified filter bar pairing `SearchField`, filter slots, result counter, and action slot.
- **`Pagination` (`pagination.tsx`):** `nav aria-label="Pagination"` with range readout and Previous/Next controls.
- **`TintedMetricCard` & `MetricStrip` (`metric-card.tsx`):** Curated operational KPI tiles (`ice`, `sage`, `sand`, `slate`, `neutral`) and hairline multi-column strips.
- **`ChartContainer` (`chart-container.tsx`) & `AreaTrendChart` (`trend-chart.tsx`):** Interactive SVG vector trend container with legend pills and keyboard-focusable / hoverable point tooltip pills.
- **`ProgressBar` (`progress.tsx`) & `Timeline` / `ActivityFeed` (`timeline.tsx`):** Accessible `role="progressbar"` indicators and avatar-anchored activity feeds.

---

## 6. Overlays (`components/ui/`)

- **`Dialog` (`dialog.tsx`):** Focus-trapped modal (`Tab` / `Shift+Tab`), focus restoration on close, `Escape` & backdrop dismissal.
- **`Drawer` (`drawer.tsx`):** Right or left slide-over panel with `Escape` handling and focus initialization.
- **`Popover` (`popover.tsx`):** Triggered contextual surface with outside-click and `Escape` dismissal.
- **`ConfirmationDialog` (`confirmation-dialog.tsx`):** Guarded confirmation dialog (`default` and `danger` variants).
- **`ToastProvider` & `useToast()` (`toast.tsx`):** Root-mounted `aria-live="polite"` toast notification manager (`info`, `success`, `warning`, `danger`).
- **`CommandMenu` (`command-menu.tsx`):** Searchable keyboard command palette supporting `ArrowDown`, `ArrowUp`, `Enter`, and `Escape`, mounted inside `AppShell` (`⌘K`).

---

## 7. Product-Specific Foundations (`components/product/`)

- **`ModuleNavItem` (`module-nav-item.tsx`):** Active-indicator rail navigation item with collapsed tooltip support.
- **`OrganizationSwitcher` / `WorkspaceSelector` (`workspace-selector.tsx`):** Multi-tenant workspace switcher for both dark shell and light canvas contexts.
- **`ModuleStatusIndicator` (`module-status-indicator.tsx`):** Clean `enabled`, `disabled`, `restricted`, and `planned` status rows with prerequisite notes.
- **`BusinessMetric` (`business-metric.tsx`):** Domain alias of `TintedMetricCard`.
- **`ActivityEntry` (`activity-entry.tsx`):** Single-row actor + action + target + timestamp feed entry.
- **`AiMessageContainer`, `SourceCitation`, & `ApprovalStatus` (`ai-primitives.tsx`):** Grounded AI turn cards, chunk reference badges, and explicit human-approval status tags (`pending`, `approved_executed`, `rejected`, `expired`, `failed`).
