"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bell, CheckCheck, ExternalLink, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { formatWorkspaceDate, useUserPreferences } from "@/lib/preferences-context";
import type { NotificationRead } from "@/lib/types";
import { useAsyncResource } from "@/lib/use-async-resource";

export const NOTIFICATIONS_CHANGED_EVENT = "nbos-notifications-changed";

export function emitNotificationsChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
  }
}

export function NotificationPopover({
  organizationId,
  canRead,
  onOpenChange,
}: {
  organizationId: string;
  canRead: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { prefs } = useUserPreferences();

  const [open, setOpen] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const {
    data: notifications,
    loading,
    error: fetchError,
    reload,
    setData: setNotifications,
  } = useAsyncResource<NotificationRead[]>(
    async () => {
      const rows = await apiFetch<NotificationRead[]>(
        `/api/v1/organizations/${organizationId}/notifications`
      );
      return Array.isArray(rows) ? rows : [];
    },
    [],
    Boolean(organizationId && canRead),
    [organizationId, canRead]
  );

  useEffect(() => {
    const onChanged = () => reload();
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged);
  }, [reload]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const unreadCount = notifications.filter((n) => !n.read_at).length;
  const error = mutationError ?? fetchError;

  const markRead = async (id: string) => {
    setMutationError(null);
    try {
      const updated = await apiFetch<NotificationRead>(
        `/api/v1/organizations/${organizationId}/notifications/${id}/read`,
        { method: "POST" }
      );
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === id
            ? { ...n, read_at: updated?.read_at ?? new Date().toISOString() }
            : n
        )
      );
      emitNotificationsChanged();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to mark notification as read."
      );
    }
  };

  const markAllRead = async () => {
    if (unreadCount === 0) return;
    setMarkingAll(true);
    setMutationError(null);
    try {
      await apiFetch<{ updated_count: number }>(
        `/api/v1/organizations/${organizationId}/notifications/read-all`,
        { method: "POST" }
      );
      const nowIso = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((n) => (n.read_at ? n : { ...n, read_at: nowIso }))
      );
      emitNotificationsChanged();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to mark all notifications as read."
      );
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          onOpenChange?.(next);
          if (next && canRead) reload();
        }}
        aria-label={`Workspace notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="nbos-focusable relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-secondary)] transition-colors hover:bg-[var(--nbos-hover-bg)] cursor-pointer"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="nbos-mono absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--nbos-accent)] px-1 text-[10px] font-bold text-[var(--nbos-accent-contrast)]">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notification center"
          className="nbos-animate-dialog absolute right-0 top-11 z-[var(--nbos-z-dropdown)] w-[min(360px,calc(100vw-2rem))] overflow-hidden rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] shadow-[var(--nbos-shadow-popover)]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--nbos-border-subtle)] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
                Notifications
              </span>
              {unreadCount > 0 && (
                <Badge tone="accent">{unreadCount} new</Badge>
              )}
            </div>
            <div className="flex items-center gap-2">
              {canRead && (
                <button
                  type="button"
                  onClick={() => {
                    setMutationError(null);
                    reload();
                  }}
                  aria-label="Refresh notifications"
                  className="nbos-focusable rounded p-1 text-[var(--nbos-ink-muted)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)] cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                </button>
              )}
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={markingAll}
                  onClick={() => void markAllRead()}
                  className="nbos-focusable inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] font-semibold text-[var(--nbos-accent)] hover:bg-[var(--nbos-hover-bg)] disabled:opacity-50 cursor-pointer"
                >
                  <CheckCheck className="h-3 w-3" aria-hidden="true" />
                  Mark all
                </button>
              )}
              {canRead && (
                <Link
                  href="/app/notifications"
                  onClick={() => setOpen(false)}
                  className="nbos-focusable rounded px-1.5 py-1 text-[11px] font-semibold text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-hover-bg)]"
                >
                  Inbox
                </Link>
              )}
            </div>
          </div>

          <div className="max-h-80 divide-y divide-[var(--nbos-border-subtle)] overflow-y-auto">
            {!canRead ? (
              <p className="p-4 text-xs text-[var(--nbos-ink-muted)]">
                Notifications require the `notifications.read` permission in this organization.
              </p>
            ) : loading && notifications.length === 0 ? (
              <div className="flex items-center justify-center gap-2 p-6 text-xs text-[var(--nbos-ink-muted)]">
                <Spinner size="xs" label="Loading notifications" />
                <span>Checking notifications...</span>
              </div>
            ) : error ? (
              <div className="space-y-2 p-4 text-xs">
                <p className="font-medium text-[var(--nbos-danger)]">{error}</p>
                <Button size="sm" variant="secondary" onClick={reload}>
                  Retry
                </Button>
              </div>
            ) : notifications.length === 0 ? (
              <div className="p-6 text-center">
                <p className="text-xs font-semibold text-[var(--nbos-ink-primary)]">
                  No workspace notifications
                </p>
                <p className="mt-1 text-[11px] text-[var(--nbos-ink-muted)]">
                  Alerts for assignments, approvals, and workspace updates appear here.
                </p>
              </div>
            ) : (
              notifications.slice(0, 6).map((n) => (
                <div
                  key={n.id}
                  className={`space-y-1.5 p-3.5 transition-colors ${
                    n.read_at ? "bg-transparent" : "bg-[var(--nbos-accent-tint)]/30"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {!n.read_at && (
                        <span
                          aria-label="Unread"
                          className="h-2 w-2 shrink-0 rounded-full bg-[var(--nbos-accent)]"
                        />
                      )}
                      <p className="truncate text-xs font-semibold text-[var(--nbos-ink-primary)]">
                        {n.title}
                      </p>
                    </div>
                    {!n.read_at && (
                      <button
                        type="button"
                        onClick={() => void markRead(n.id)}
                        className="nbos-focusable shrink-0 rounded text-[11px] font-semibold text-[var(--nbos-accent)] hover:underline cursor-pointer"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                  {n.body && (
                    <p className="text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                      {n.body}
                    </p>
                  )}
                  <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                    <span className="nbos-mono text-[var(--nbos-ink-muted)]">
                      {n.category} · {formatWorkspaceDate(n.created_at, prefs.dateFormat)}
                    </span>
                    {n.action_url && (
                      <Link
                        href={n.action_url}
                        onClick={() => setOpen(false)}
                        className="inline-flex items-center gap-1 font-semibold text-[var(--nbos-accent)] hover:underline"
                      >
                        Open
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
