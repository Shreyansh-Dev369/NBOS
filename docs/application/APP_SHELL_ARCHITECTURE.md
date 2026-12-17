# NBOS Application Shell Architecture

**Document:** `docs/application/APP_SHELL_ARCHITECTURE.md`  
**Implementation:** `apps/web/src/components/shell/*`, `apps/web/src/components/layout/workspace-frame.tsx`, `apps/web/src/lib/preferences-context.tsx`

---

## 1. Shell Foundation & Layout Frame

The authenticated NBOS application shell (`AppShell`) renders a two-surface architectural composition aligned with the Prompt 01 design system:

- **Outer Obsidian Chrome (`--nbos-shell-bg`: `#121317` light / `#08090B` dark):** Anchors the persistent left sidebar (`236px` expanded / `74px` collapsed) containing the NBOS Keystone badge, `OrganizationSwitcher`, grouped module navigation (`ModuleNavItem`), and user sign-out controls.
- **Inner Rounded Workspace Frame (`--nbos-bg-canvas`: `#F8F7F4` light / `#0B0C0F` dark):** Houses the sticky topbar (`64px` height), `WorkspacePageHeader`, and `<main>` workspace canvas (`max-w-[1152px]`).

---

## 2. Shell Subcomponents & Responsibilities

| Component | File | Purpose |
|---|---|---|
| **AppShell** | `components/shell/app-shell.tsx` | Orchestrates session verification (`AuthProvider`), persisted preferences (`useUserPreferences`), desktop sidebar, focus-trapped mobile drawer, topbar landmarks, `CommandMenu`, and `QuickCreateModal`. |
| **OrganizationSwitcher** | `components/product/workspace-selector.tsx` | Displays organization initials badge, slug identifier, active role, and accessible listbox switching across memberships (`POST /organizations/{org_id}/switch`) in both expanded and collapsed sidebar modes. |
| **ModuleNavItem** | `components/product/module-nav-item.tsx` | Renders active route state (`aria-current="page"`), right-side `<Tooltip>` in collapsed mode, and honest non-interactive `"Planned"` badge states for upcoming modules (`Reports`). |
| **GlobalSearchBox** | `components/shell/global-search.tsx` | Debounced (`220ms`) live search (`GET /organizations/{org_id}/search`) across Tasks, Projects, CRM, ERP Core, and Finance with grouped results, keyboard navigation (`/` focus, `↑`/`↓`, `Enter`, `Esc`), clear button, empty state, and error retry. |
| **NotificationPopover** | `components/shell/notification-popover.tsx` | Unread badge counter, manual refresh, mark individual read, mark all read (`POST /notifications/read-all`), destination links, loading/empty/error states, and cross-component sync via `nbos-notifications-changed`. |
| **HelpPopover** | `components/shell/help-popover.tsx` | Keyboard shortcuts cheat sheet (`Ctrl/⌘+K`, `/`, `Esc`), active workspace context summary, and documentation links. |
| **ProfileMenu** | `components/shell/profile-menu.tsx` | Account identity summary, Profile & Preferences link, Organization Settings link (permission-gated), Light/Dark theme toggle, Sidebar layout toggle, Design System inspector (admin-gated), and Sign Out (`POST /auth/logout`). |
| **QuickCreateModal** | `components/shell/quick-create-modal.tsx` | Reusable creation dialog for Tasks, CRM Leads, Projects, and Finance Transactions, shared between `CommandMenu` (`⌘K`) and Executive Dashboard Quick Actions. |

---

## 3. Session & Preference Persistence

- **Client Pre-Paint & Instant Feedback:** Theme (`nbos-theme`) and workspace preferences (`nbos-user-prefs`: `sidebarCollapsed`, `dateFormat`, `density`, `timezoneDisplay`) are managed via `useSyncExternalStore` over `localStorage` and custom window events so updates reflect immediately across tabs and page reloads.
- **Server Synchronization:** Profile and display preferences synchronize to `users.preferences_json` via `PATCH /api/v1/auth/me` and hydrate automatically on `GET /api/v1/auth/me` (`applyServerPreferences`).
