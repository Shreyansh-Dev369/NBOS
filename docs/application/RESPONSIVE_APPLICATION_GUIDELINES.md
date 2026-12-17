# NBOS Responsive Application Guidelines

**Status:** Implemented and verified across Desktop (`1440×900`), Tablet (`768×1024`), and Mobile (`375×812`) viewports.

## Breakpoint & Layout Architecture

NBOS follows the Prompt 1 layout token set in `apps/web/src/styles/tokens.css` integrated into `apps/web/src/components/shell/app-shell.tsx`:

| Viewport Tier | Width Range | Sidebar Presentation | Topbar Controls | Content Grid Behavior |
| :--- | :--- | :--- | :--- | :--- |
| **Desktop (`lg+`)** | `>= 1024px` | Sticky dark obsidian sidebar (`236px` expanded / `74px` collapsed), inset white/canvas rounded frame (`lg:my-2.5 lg:mr-2.5 lg:rounded-[var(--nbos-radius-xl)]`) | Breadcrumbs, inline desktop search combobox (`w-56 xl:w-64`), Command Palette trigger (showing `⌘K` + `"Commands"` on `xl+`), Theme toggle, Notifications, Help popover, Profile dropdown | 12-column dashboard grids (`lg:grid-cols-12`, `7/5` hero + metrics, `5/7` attention + tasks, `6/6` projects + CRM) |
| **Tablet (`sm`–`md`)** | `640px – 1023px` | Hidden static sidebar; accessible mobile navigation drawer triggered by hamburger button | Compact topbar with single-segment/truncated breadcrumbs (`compactMobile`), full-featured `Help` + `Notifications` + `Profile` triggers, search modal button (`<md`) or inline combobox | Hero and metrics stack (`grid-cols-1`), metric sub-cards switch to `sm:grid-cols-2`, Finance ledger sub-metrics use `sm:grid-cols-4`, action rows wrap cleanly |
| **Mobile (`<640px`)** | `320px – 639px` (QA verified at `375×812`) | Accessible focus-trapped slide-over drawer (`w-72 max-w-[85vw]`) with backdrop click dismissal and `Escape` close | Hamburger trigger (`Open navigation`), compact untruncated active breadcrumb (`Overview` hides intermediate crumbs on 3+ depth), icon-sized Search modal button, Command button, Theme button, Notification popover (`w-[min(360px,calc(100vw-2rem))]`), Avatar trigger; secondary `HelpPopover` hidden on `<sm` to preserve header breathing room | Single-column flow, `grid-cols-2` compact counters inside Tasks/Projects overview, `min-w-0` + `overflow-x-hidden` safeguards preventing horizontal document scroll (`scrollWidth <= clientWidth`) |

---

## Key Responsive Patterns Enforced

1. **Mobile Topbar Budget (`375px` Zero-Truncation Rule)**
   - Right-hand header controls keep `gap-1.5` and `px-3` horizontal padding on mobile, and hide non-essential label text (`Commands`, `⌘K`, desktop full user name) and the secondary `HelpPopover` (`hidden sm:block`) so the active page breadcrumb (`Overview`, `My Work`, `Settings`) renders untruncated on `375px` viewports.
2. **Accessible Mobile Drawer (`apps/web/src/components/shell/app-shell.tsx`)**
   - Uses `role="dialog"`, `aria-modal="true"`, `aria-label="Workspace navigation menu"`, initial focus into the drawer, `Tab`/`Shift+Tab` focus wrapping within focusable elements inside `mobileDrawerRef`, `Escape` key handler, and focus restoration back to `mobileTriggerRef` on close.
3. **Mobile Search Dialog (`apps/web/src/components/shell/global-search.tsx`)**
   - At `<768px` (`md:hidden`), clicking the topbar search button opens a dedicated modal (`role="dialog"`, `aria-label="Global workspace search"`, `max-w-lg`) rather than squeezing an inline text input beside five header buttons.
4. **Overflow & Grid Track Safeguards**
   - All `lg:col-span-*` children include `min-w-0` so long task titles, invoice references, email addresses, and chart containers truncate with `truncate` / wrap cleanly instead of expanding flex/grid tracks beyond the viewport.
   - `TintedMetricCard`, `PagePanel`, date preset groups, and quick-action toolbars use `flex-wrap` and `grid-cols-2 sm:grid-cols-4` rather than fixed-width button bars.

---

## Keyboard & Accessibility Compliance Summary

- **Targets WCAG 2.2 AA:** Semantic `<aside>`, `<nav>`, `<header>`, `<main>`, `<nav aria-label="Breadcrumb">`, `aria-current="page"`, accessible icon-button `aria-label`s, `--nbos-focus-ring` visible keyboard rings (`nbos-focusable`).
- **Keyboard Shortcuts & Navigation:**
  - `Ctrl+K` / `Cmd+K` toggles Command Palette (`CommandMenu` dialog with `ArrowUp`/`ArrowDown`/`Enter`/`Escape`).
  - `/` (outside inputs/textareas) focuses desktop global search (`combobox` with `ArrowUp`/`ArrowDown`/`Enter`/`Escape`).
  - `ArrowUp` / `ArrowDown` moves focus smoothly between expanded sidebar items (`handleSidebarKeyDown`).
  - Collapsed sidebar mode displays accessible right-aligned tooltips (`Tooltip side="right"`) alongside `title` and screen-reader labels.
- **Reduced Motion:** `globals.css` / motion utility classes honor user motion settings without blocking interactive dialogs or drawers.
