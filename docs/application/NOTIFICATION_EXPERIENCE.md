# NBOS Notification Experience

**Status:** Implemented (`apps/api/src/nbos/api/v1/notifications.py`, `apps/api/src/nbos/services/notification_service.py`, `apps/web/src/components/shell/notification-popover.tsx`, `apps/web/src/app/app/notifications/page.tsx`)

## Architecture Principles

1. **Real Backend Storage & Tenant Isolation:** Notifications live in PostgreSQL/SQLite (`notifications` table) scoped strictly by `(organization_id, recipient_user_id)` and filtered by each notification's `required_permission` against `TenantContext.permissions`. No synthetic or client-fabricated notifications are generated.
2. **Honest Synchronization Model:** NBOS v1 does not run a WebSocket notification server. Instead, `NotificationPopover` and `/app/notifications` fetch on mount, fetch on popover open, provide manual `Refresh` triggers, reload upon organization switch (`nbos-notifications-changed` custom DOM event dispatched inside `auth-context.tsx`), and synchronize badge counts immediately whenever a notification or inbox batch is marked read.

---

## API Contracts

All endpoints under `/api/v1/organizations/{org_id}/notifications` enforce `require_permission("notifications.read")` and resolve `tenant.user_id` + `tenant.organization_id` from the validated server JWT and `org_id` path context:

| Endpoint | Method | Purpose | Response |
| :--- | :--- | :--- | :--- |
| `/api/v1/organizations/{org_id}/notifications` | `GET` | Lists up to 50 most recent notifications ordered by `created_at DESC`, optionally filtered by `?unread_only=true`, omitting items whose `required_permission` the caller lacks. | `list[NotificationRead]` |
| `/api/v1/organizations/{org_id}/notifications/{notification_id}/read` | `POST` | Sets `read_at` timestamp if not already read, enforcing both `organization_id` and `recipient_user_id` ownership (`404 NotFoundError` otherwise). | `NotificationRead` |
| `/api/v1/organizations/{org_id}/notifications/read-all` | `POST` | Marks all unread notifications belonging to the caller in the active organization as read in a single transactional update. | `{ "updated_count": int }` |

---

## UI Surfaces

### 1. Topbar Notification Center (`NotificationPopover`)
- **Trigger:** Circular icon button with `aria-label="Workspace notifications"` (appending `({unreadCount} unread)` when nonzero) and an unread pill counter (`9+` cap).
- **Header Controls:**
  - Unread badge (`{unreadCount} new`).
  - Manual refresh icon button (`aria-label="Refresh notifications"` with loading spin state).
  - Batch action (`Mark all`) calling `POST .../read-all` when `unreadCount > 0`.
  - `Inbox` link to `/app/notifications`.
- **Notification Rows (up to 6 latest items in popover):**
  - Unread indicator dot (`--nbos-accent`), highlighted unread tint (`bg-[var(--nbos-accent-tint)]/30`), title, body, category + date formatted per user `dateFormat` preference (`formatWorkspaceDate`), individual `Mark read` button, and safe internal `Open` destination (`action_url`).
- **Complete States:**
  - **Permission denied (`!canRead`):** Shows explicit `notifications.read` requirement copy instead of calling the API.
  - **Loading:** Inline `Spinner` ("Checking notifications...").
  - **Error:** Clear error message + `Retry` button for both initial load failures and mutation failures (`Mark read` / `Mark all`).
  - **Empty:** Calm explanatory empty state ("No workspace notifications").
- **Keyboard & Dismissal:** Closes on `Escape` key and outside `mousedown` clicks.

### 2. Full Notification Inbox (`/app/notifications`)
- Dedicated workspace route linked from the topbar popover and Command Palette (`Go to Notifications` when `hasPermission("notifications.read")`).
- Supports `All` / `Unread` tab filtering via `SectionTabs` with live badge counts.
- Supports `Refresh`, per-item `Mark read` with button loading state, header `Mark all as read` action with toast confirmation, destination navigation (`action_url`), and full `EmptyState` / `ErrorState` / `LoadingState` handling.
- Calls `emitNotificationsChanged()` (`NOTIFICATIONS_CHANGED_EVENT = "nbos-notifications-changed"`) after mutations so the topbar bell badge updates instantaneously without waiting for navigation or manual refresh.
