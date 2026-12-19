"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  FolderKanban,
  ListChecks,
  Plus,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import { useUserPreferences } from "@/lib/preferences-context";
import {
  formatEnumLabel,
  formatOrgDisplayDate,
  isoToOrgDateKey,
  todayOrgDateKey,
} from "@/lib/project-task-utils";
import type {
  NotificationRead,
  OrganizationRead,
  PaginatedResponse,
  ProjectRead,
  TaskListResponse,
  TaskRead,
} from "@/lib/types";
import { AppShell } from "@/components/shell/app-shell";
import { emitNotificationsChanged } from "@/components/shell/notification-popover";
import {
  QuickCreateModal,
  WORKSPACE_MUTATED_EVENT,
  emitWorkspaceMutated,
} from "@/components/shell/quick-create-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TintedMetricCard } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { ProgressBar } from "@/components/ui/progress";
import { SectionTabs } from "@/components/ui/section-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";
import { useToast } from "@/components/ui/toast";
import { formatDisplayDateTime, getStatusBadgeTone } from "@/components/modules/module-shared";

type MyWorkTab =
  | "today_overdue"
  | "assigned"
  | "upcoming"
  | "completed"
  | "projects"
  | "notifications";

export default function MyWorkPage() {
  const { activeOrgId, user, isModuleEnabled, hasPermission } = useAuth();
  const { prefs } = useUserPreferences();
  const { notify } = useToast();
  const orgId = activeOrgId ?? "";

  const canReadOrg = hasPermission("org.read");
  const canReadTasks = isModuleEnabled("tasks") && hasPermission("tasks.read");
  const canWriteTasks =
    isModuleEnabled("tasks") && hasPermission("tasks.write");
  const canReadProjects =
    isModuleEnabled("projects") && hasPermission("projects.read");
  const canReadNotifs = hasPermission("notifications.read");

  const [tab, setTab] = useState<MyWorkTab>("assigned");
  const [createOpen, setCreateOpen] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [syncingAlerts, setSyncingAlerts] = useState(false);

  const { data, loading, error, reload } = useAsyncResource<{
    org: OrganizationRead | null;
    myTasks: TaskRead[];
    upcomingTasks: TaskRead[];
    completedTasks: TaskRead[];
    projects: ProjectRead[];
    notifications: NotificationRead[];
  }>(
    async () => {
      const [
        org,
        myRes,
        upcomingRes,
        completedRes,
        projectsRes,
        notifRes,
      ] = await Promise.all([
        canReadOrg
          ? apiFetch<OrganizationRead>(`/api/v1/organizations/${orgId}`)
          : Promise.resolve(null),
        canReadTasks
          ? apiFetch<TaskListResponse>(
              `/api/v1/organizations/${orgId}/tasks?view=my&sort_by=due_at&sort_dir=asc&limit=50`
            )
          : Promise.resolve(null),
        canReadTasks && user?.id
          ? apiFetch<TaskListResponse>(
              `/api/v1/organizations/${orgId}/tasks?view=upcoming&assignee_id=${user.id}&sort_by=due_at&sort_dir=asc&limit=50`
            )
          : Promise.resolve(null),
        canReadTasks && user?.id
          ? apiFetch<TaskListResponse>(
              `/api/v1/organizations/${orgId}/tasks?view=completed&assignee_id=${user.id}&sort_by=updated_at&sort_dir=desc&limit=25`
            )
          : Promise.resolve(null),
        canReadProjects
          ? apiFetch<PaginatedResponse<ProjectRead>>(
              `/api/v1/organizations/${orgId}/projects?my_only=true&limit=20`
            )
          : Promise.resolve(null),
        canReadNotifs
          ? apiFetch<NotificationRead[]>(
              `/api/v1/organizations/${orgId}/notifications`
            )
          : Promise.resolve([]),
      ]);

      return {
        org,
        myTasks: myRes?.items ?? [],
        upcomingTasks: upcomingRes?.items ?? [],
        completedTasks: completedRes?.items ?? [],
        projects: projectsRes?.items ?? [],
        notifications: notifRes ?? [],
      };
    },
    {
      org: null,
      myTasks: [],
      upcomingTasks: [],
      completedTasks: [],
      projects: [],
      notifications: [],
    },
    Boolean(orgId) && (canReadTasks || canReadProjects || canReadNotifs),
    [
      orgId,
      canReadOrg,
      canReadTasks,
      canReadProjects,
      canReadNotifs,
      user?.id,
    ]
  );

  useEffect(() => {
    const onMutated = () => reload();
    window.addEventListener(WORKSPACE_MUTATED_EVENT, onMutated);
    return () => window.removeEventListener(WORKSPACE_MUTATED_EVENT, onMutated);
  }, [reload]);

  const orgTz = data.org?.timezone ?? "UTC";
  const todayKey = todayOrgDateKey(orgTz);

  const dueTodayTasks = data.myTasks.filter(
    (t) =>
      t.status !== "completed" &&
      t.status !== "cancelled" &&
      isoToOrgDateKey(t.due_at, orgTz) === todayKey
  );
  const myOverdueTasks = data.myTasks.filter((t) => t.is_overdue);
  const openAssigned = data.myTasks.filter(
    (t) => t.status !== "completed" && t.status !== "cancelled"
  );
  const todayAndOverdueList = [
    ...myOverdueTasks,
    ...dueTodayTasks.filter(
      (dt) => !myOverdueTasks.some((ot) => ot.id === dt.id)
    ),
  ];
  const unreadNotifs = data.notifications.filter((n) => !n.read_at);

  const completeTask = async (taskId: string) => {
    setBusyTaskId(taskId);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/tasks/${taskId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "completed" }),
      });
      notify({ title: "Task completed", tone: "success" });
      emitWorkspaceMutated();
      reload();
    } catch (err) {
      notify({
        title: "Cannot update task",
        description: err instanceof ApiClientError ? err.message : undefined,
        tone: "danger",
      });
    } finally {
      setBusyTaskId(null);
    }
  };

  const syncDeadlines = async () => {
    setSyncingAlerts(true);
    try {
      const res = await apiFetch<{ notifications_created: number }>(
        `/api/v1/organizations/${orgId}/tasks/notifications/sync-deadlines`,
        { method: "POST" }
      );
      notify({
        title: "Deadline alerts checked",
        description:
          res.notifications_created > 0
            ? `${res.notifications_created} new deadline reminder(s) generated.`
            : "All upcoming and overdue reminders are up to date.",
        tone: "info",
      });
      reload();
    } catch (err) {
      notify({
        title: "Sync unavailable",
        description: err instanceof ApiClientError ? err.message : undefined,
        tone: "danger",
      });
    } finally {
      setSyncingAlerts(false);
    }
  };

  const markNotifRead = async (notificationId: string) => {
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/notifications/${notificationId}/read`,
        { method: "POST" }
      );
      emitNotificationsChanged();
      reload();
    } catch (err) {
      notify({
        title: "Could not mark notification read",
        description: err instanceof ApiClientError ? err.message : undefined,
        tone: "danger",
      });
    }
  };

  const renderTaskList = (rows: TaskRead[], emptyText: string) =>
    rows.length === 0 ? (
      <EmptyState
        title="Queue clear"
        description={emptyText}
        action={
          canWriteTasks ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setCreateOpen(true)}
            >
              Create a task
            </Button>
          ) : undefined
        }
      />
    ) : (
      <ul className="divide-y divide-[var(--nbos-border-subtle)]">
        {rows.map((t) => (
          <li
            key={t.id}
            className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Link
                  href={`/app/tasks/${t.id}`}
                  className="font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                >
                  {t.title}
                </Link>
                {t.project_code && t.project_id && (
                  <Link
                    href={`/app/projects/${t.project_id}`}
                    className="rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-surface-2)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--nbos-accent)] hover:underline"
                  >
                    {t.project_code}
                  </Link>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--nbos-ink-muted)]">
                Priority: {t.priority} · Source: {t.source_module}
                {t.due_at
                  ? ` · Due ${formatOrgDisplayDate(t.due_at, prefs.dateFormat, orgTz)}`
                  : ""}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Badge
                tone={
                  t.status === "completed"
                    ? "success"
                    : t.is_overdue
                      ? "danger"
                      : getStatusBadgeTone(t.status)
                }
              >
                {t.is_overdue ? "overdue" : formatEnumLabel(t.status)}
              </Badge>
              {canWriteTasks &&
                t.status !== "completed" &&
                t.status !== "cancelled" && (
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={`Mark ${t.title} complete`}
                    loading={busyTaskId === t.id}
                    onClick={() => void completeTask(t.id)}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Complete
                  </Button>
                )}
            </div>
          </li>
        ))}
      </ul>
    );

  return (
    <AppShell
      title="My Work"
      subtitle={`Personal delivery queue for ${
        user?.full_name ?? "current user"
      } (${orgTz}).`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {canReadTasks && (
            <Button
              size="sm"
              variant="secondary"
              loading={syncingAlerts}
              onClick={() => void syncDeadlines()}
            >
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              Check deadline alerts
            </Button>
          )}
          {canWriteTasks && (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New task
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        {!canReadTasks && !canReadProjects && !canReadNotifs ? (
          <EmptyState
            title="No My Work modules available"
            description="Your organization role does not currently grant read access to Tasks, Projects, or Notifications."
          />
        ) : loading ? (
          <LoadingState label="Loading your personal queue..." />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
        <>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <TintedMetricCard
            label="My Open Tasks"
            value={openAssigned.length}
            sublabel="Active personal backlog"
            tint="ice"
            icon={<ListChecks className="h-4 w-4" aria-hidden="true" />}
          />
          <TintedMetricCard
            label="Due Today"
            value={dueTodayTasks.length}
            sublabel={`${data.upcomingTasks.length} upcoming (7d)`}
            tint="slate"
            icon={<CalendarClock className="h-4 w-4" aria-hidden="true" />}
          />
          <TintedMetricCard
            label="Overdue"
            value={myOverdueTasks.length}
            sublabel="Past target date"
            tint={myOverdueTasks.length > 0 ? "sand" : "sage"}
            icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
          />
          <TintedMetricCard
            label="My Active Projects"
            value={data.projects.length}
            sublabel="Owned or member projects"
            tint="neutral"
            icon={<FolderKanban className="h-4 w-4" aria-hidden="true" />}
          />
          <TintedMetricCard
            label="Recently Completed"
            value={data.completedTasks.length}
            sublabel={`${unreadNotifs.length} unread alerts`}
            tint="sage"
            icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
          />
        </div>

        <SectionTabs
          ariaLabel="My work queue tabs"
          value={tab}
          onChange={setTab}
          tabs={[
            {
              code: "assigned",
              label: "Assigned to Me",
              count: openAssigned.length,
            },
            {
              code: "today_overdue",
              label: "Due Today & Overdue",
              count: todayAndOverdueList.length,
            },
            {
              code: "upcoming",
              label: "Upcoming (7d)",
              count: data.upcomingTasks.length,
            },
            {
              code: "completed",
              label: "Completed",
              count: data.completedTasks.length,
            },
            {
              code: "projects",
              label: "My Projects",
              count: data.projects.length,
            },
            {
              code: "notifications",
              label: "Notifications",
              count: unreadNotifs.length,
            },
          ]}
        />

        {loading && !data.myTasks.length ? (
          <LoadingState label="Loading your personal work queues..." />
        ) : error ? (
          <ErrorState
            title="Could not load My Work"
            message={error}
            onRetry={reload}
          />
        ) : (
          <PagePanel
            title={
              tab === "assigned"
                ? "Tasks Assigned to Me"
                : tab === "today_overdue"
                  ? "Tasks Due Today & Overdue"
                  : tab === "upcoming"
                    ? "Upcoming Tasks (Next 7 Days)"
                    : tab === "completed"
                      ? "Recently Completed Tasks"
                      : tab === "projects"
                        ? "My Project Engagements"
                        : "My Notifications"
            }
          >
            {tab === "assigned" &&
              renderTaskList(
                openAssigned,
                "No open tasks are currently assigned to your account."
              )}

            {tab === "today_overdue" &&
              renderTaskList(
                todayAndOverdueList,
                "Nothing overdue or due today across your assignments."
              )}

            {tab === "upcoming" &&
              renderTaskList(
                data.upcomingTasks,
                "No upcoming tasks scheduled within the next 7 days."
              )}

            {tab === "completed" &&
              renderTaskList(
                data.completedTasks,
                "No completed tasks recorded recently."
              )}

            {tab === "projects" &&
              (data.projects.length === 0 ? (
                <EmptyState
                  title="No assigned projects"
                  description="You are not yet an owner or member on any active project."
                />
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {data.projects.map((p) => (
                    <Link
                      key={p.id}
                      href={`/app/projects/${p.id}`}
                      className="block rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/60 p-4 transition-colors hover:border-[var(--nbos-accent)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--nbos-ink-primary)]">
                          {p.code} — {p.name}
                        </span>
                        <Badge tone={getStatusBadgeTone(p.status)}>
                          {formatEnumLabel(p.status)}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--nbos-ink-muted)]">
                        {p.completed_tasks}/{p.total_tasks} tasks completed ·{" "}
                        {p.overdue_tasks} overdue
                      </p>
                      <div className="mt-3">
                        <ProgressBar
                          value={p.progress_percent}
                          label={`${p.name} progress`}
                          size="sm"
                        />
                      </div>
                    </Link>
                  ))}
                </div>
              ))}

            {tab === "notifications" &&
              (data.notifications.length === 0 ? (
                <EmptyState
                  title="Inbox caught up"
                  description="Project, task assignment, and deadline notifications will appear here."
                />
              ) : (
                <ul className="divide-y divide-[var(--nbos-border-subtle)] text-xs">
                  {data.notifications.map((n) => (
                    <li
                      key={n.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          {!n.read_at && (
                            <span
                              className="h-2 w-2 rounded-full bg-[var(--nbos-accent)]"
                              aria-label="Unread"
                            />
                          )}
                          {n.action_url ? (
                            <Link
                              href={n.action_url}
                              className="font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                            >
                              {n.title}
                            </Link>
                          ) : (
                            <span className="font-semibold text-[var(--nbos-ink-primary)]">
                              {n.title}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--nbos-ink-muted)]">
                          {n.body} · {formatDisplayDateTime(n.created_at)}
                        </p>
                      </div>
                      {!n.read_at && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void markNotifRead(n.id)}
                        >
                          Mark read
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              ))}
          </PagePanel>
        )}
        </>
        )}
      </div>

      <QuickCreateModal
        kind={createOpen ? "task" : null}
        organizationId={orgId}
        defaultAssigneeUserId={user?.id}
        onClose={() => setCreateOpen(false)}
        onCreated={() => reload()}
      />
    </AppShell>
  );
}
