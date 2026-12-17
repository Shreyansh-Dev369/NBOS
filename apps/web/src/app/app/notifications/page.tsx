"use client";

import Link from "next/link";
import { useState } from "react";
import { Bell, Check, CheckCheck, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { emitNotificationsChanged } from "@/components/shell/notification-popover";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SectionTabs } from "@/components/ui/section-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";
import { useToast } from "@/components/ui/toast";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatWorkspaceDate, useUserPreferences } from "@/lib/preferences-context";
import type { NotificationRead } from "@/lib/types";
import { useAsyncResource } from "@/lib/use-async-resource";

export default function NotificationsInboxPage() {
  const { activeMembership, hasPermission } = useAuth();
  const { prefs } = useUserPreferences();
  const { notify } = useToast();
  const orgId = activeMembership?.organization_id;
  const canRead = hasPermission("notifications.read");

  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const { data: notifications, loading, error, reload, setData } =
    useAsyncResource<NotificationRead[]>(
      () =>
        apiFetch<NotificationRead[]>(
          `/api/v1/organizations/${orgId}/notifications`
        ),
      [],
      Boolean(orgId && canRead),
      [orgId, canRead]
    );

  const markRead = async (id: string) => {
    if (!orgId) return;
    setBusyId(id);
    setMutationError(null);
    try {
      const updated = await apiFetch<NotificationRead>(
        `/api/v1/organizations/${orgId}/notifications/${id}/read`,
        { method: "POST" }
      );
      setData((prev) => prev.map((n) => (n.id === id ? updated : n)));
      emitNotificationsChanged();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to mark notification as read."
      );
    } finally {
      setBusyId(null);
    }
  };

  const markAllRead = async () => {
    if (!orgId) return;
    setMarkingAll(true);
    setMutationError(null);
    try {
      await apiFetch<{ updated_count: number }>(
        `/api/v1/organizations/${orgId}/notifications/read-all`,
        { method: "POST" }
      );
      const nowIso = new Date().toISOString();
      setData((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: nowIso })));
      emitNotificationsChanged();
      notify({ title: "All notifications marked read", tone: "success" });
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

  const unreadCount = notifications.filter((n) => !n.read_at).length;
  const visible =
    filter === "unread"
      ? notifications.filter((n) => !n.read_at)
      : notifications;

  return (
    <AppShell
      title="Notifications"
      subtitle="Personal tenant-scoped alerts across workspace setup, memberships, and operational events."
      actions={
        canRead ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={reload}
              disabled={loading}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Refresh
            </Button>
            {unreadCount > 0 && (
              <Button
                size="sm"
                variant="secondary"
                loading={markingAll}
                onClick={() => void markAllRead()}
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Mark all as read
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
      <div className="space-y-5">
        {!canRead ? (
          <EmptyState
            title="Notification access restricted"
            description="Your active role does not include the `notifications.read` permission."
          />
        ) : (
          <>
            {(error || mutationError) && (
              <ErrorState
                message={mutationError ?? error ?? "Failed to load notifications."}
                onRetry={reload}
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <SectionTabs
                ariaLabel="Filter notifications"
                value={filter}
                onChange={setFilter}
                tabs={[
                  { code: "all", label: "All", count: notifications.length },
                  { code: "unread", label: "Unread", count: unreadCount },
                ]}
              />
            </div>

            {loading && notifications.length === 0 ? (
              <LoadingState label="Loading notifications..." />
            ) : visible.length === 0 ? (
              <EmptyState
                title={
                  filter === "unread"
                    ? "No unread notifications"
                    : "No notifications yet"
                }
                description="Notifications appear here when workspaces are initialized, tasks are assigned, or team updates occur."
              />
            ) : (
              <div className="divide-y divide-[var(--nbos-border-subtle)] overflow-hidden rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] shadow-[var(--nbos-shadow-card)]">
                {visible.map((n) => (
                  <div
                    key={n.id}
                    className={`flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center ${
                      n.read_at ? "" : "bg-[var(--nbos-accent-tint)]/20"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                          n.read_at
                            ? "bg-[var(--nbos-surface-2)] text-[var(--nbos-ink-muted)]"
                            : "bg-[var(--nbos-tint-ice)] text-[var(--nbos-accent)]"
                        }`}
                      >
                        <Bell className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-[var(--nbos-ink-primary)]">
                            {n.title}
                          </p>
                          <Badge tone={n.read_at ? "neutral" : "accent"}>
                            {n.read_at ? "Read" : "Unread"}
                          </Badge>
                          <span className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                            {n.category}
                          </span>
                        </div>
                        {n.body && (
                          <p className="text-xs text-[var(--nbos-ink-secondary)]">
                            {n.body}
                          </p>
                        )}
                        <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                          {formatWorkspaceDate(n.created_at, prefs.dateFormat)}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {n.action_url && (
                        <Link
                          href={n.action_url}
                          className="inline-flex h-8 items-center rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-3 text-xs font-semibold text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-surface-2)]"
                        >
                          Open
                        </Link>
                      )}
                      {!n.read_at && (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={busyId === n.id}
                          onClick={() => void markRead(n.id)}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Mark read
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
