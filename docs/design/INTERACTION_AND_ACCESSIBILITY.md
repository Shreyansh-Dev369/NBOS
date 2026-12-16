# NBOS Interaction & Accessibility Guidelines

**Document:** `docs/design/INTERACTION_AND_ACCESSIBILITY.md`  
**Standard:** WCAG 2.2 Level AA  
**Stylesheet:** `apps/web/src/styles/motion.css`, `apps/web/src/styles/themes.css`

---

## 1. Motion Architecture (`motion.css`)

NBOS treats motion strictly as spatial and state communication—never ambient decoration:

| Token | Value | Use Case |
|---|---|---|
| `--nbos-duration-fast` | `120ms` | Button states, input borders, switches, hover pills |
| `--nbos-duration-standard` | `200ms` | Dialog scale-in, drawer slide, sidebar width collapse, progress bar fill |
| `--nbos-duration-slow` | `320ms` | Marketing preview reveal, subtle card entry (`.nbos-animate-in`) |
| `--nbos-ease-standard` | `cubic-bezier(0.22, 1, 0.36, 1)` | Decisive deceleration for UI surfaces |
| `--nbos-ease-enter` | `cubic-bezier(0.16, 1, 0.3, 1)` | Overlay entrance curves |

### Mandatory Motion Restraints
- Zero infinite floating loops, zero scroll parallax effects, zero heavy GPU blur overlays across full pages.
- `@media (prefers-reduced-motion: reduce)` collapses all animation and transition durations to `0.01ms !important`, disables shimmer gradients, and sets `scroll-behavior: auto`.

---

## 2. Core Accessibility Contracts (WCAG 2.2 AA)

1. **Semantic HTML First:** Actions use native `<button>` elements; navigation uses `<Link>` / `<a>`; breadcrumbs and pagination wrap inside named `<nav>` landmarks (`aria-label`).
2. **Visible Focus Boundaries:** `.nbos-focusable:focus-visible` renders a crisp dual-ring shadow (`--nbos-focus-ring`) calibrated in both Light (`#ffffff` + `#1D4ED8`) and Dark (`#14161B` + `#60A5FA`) themes; focus outlines are never removed without replacement.
3. **Modal & Drawer Focus Management:**
   - Opening `Dialog` or `CommandMenu` captures the previously active element, moves focus into the dialog panel, traps `Tab` / `Shift+Tab` inside enabled focusable elements, closes on `Escape` or backdrop click, and restores focus cleanly to the trigger element on close.
4. **Keyboard Interaction Matrix:**
   - **`⌘K` / `Ctrl+K`:** Opens/toggles global workspace `CommandMenu`; `ArrowDown` / `ArrowUp` move selection; `Enter` navigates; `Escape` dismisses.
   - **`SectionTabs`:** `ArrowLeft` / `ArrowRight` / `Home` / `End` shift active tab and focus seamlessly.
   - **`DropdownMenu`:** `ArrowDown` / `ArrowUp` cycle menu items; `Escape` closes menu.
   - **`AreaTrendChart`:** Every data point circle exposes an interactive SVG `role="button"` (`tabIndex={0}`) with descriptive `aria-label` so keyboard users inspect chart tooltips identical to mouse hover.
5. **Form Errors & Live Statuses:** Validation failures use `role="alert"` (`ErrorState` and `ValidationMessage`); async status notices and toasts use `role="status"` and `aria-live="polite"`; invalid fields expose `aria-invalid="true"`.

---

## 3. Verified QA & Contrast Audit

- **Contrast Measurements (Automated Playwright Audit on `/app/design-system`):**
  - Light theme primary heading vs `#F8F7F4`: **17.34:1** (exceeds WCAG AAA `7:1`).
  - Light theme primary CTA white vs `#1D4ED8`: **6.7:1** (exceeds WCAG AA `4.5:1`).
  - Dark theme primary heading vs `#0B0C0F`: **17.29:1** (exceeds WCAG AAA `7:1`).
  - Dark theme primary CTA `#0B111D` vs `#60A5FA`: **7.43:1** (exceeds WCAG AAA `7:1`).
- **Functional Verification:** Zero browser console errors, zero uncaught page errors, zero 404/4xx network failures across verified authenticated sessions.
