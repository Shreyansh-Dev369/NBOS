"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, FolderKanban, Plus } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import {
  QuickCreateModal,
  WORKSPACE_MUTATED_EVENT,
} from "@/components/shell/quick-create-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MetricStrip } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { ProgressBar } from "@/components/ui/progress";
import { SectionTabs } from "@/components/ui/section-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";
import { useToast } from "@/components/ui/toast";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatWorkspaceDate, useUserPreferences } from "@/lib/preferences-context";
import type {
  PaginatedResponse,
  ProjectRead,
  TaskListResponse,
  TaskRead,
} from "@/lib/types";
import { useAsyncResource } from "@/lib/use-async-resource";

interface MyWorkBundle {
  myTasks: TaskRead[];
  overdueTasks: TaskRead[];
  completedTasks: TaskRead[];
  projects: ProjectRead[];
}

const INITIAL_BUNDLE: MyWorkBundle = {
  myTasks: [],
  overdueTasks: [],
  completedTasks: [],
  projects: [],
};

export default function MyWorkPage() {
  const { user, activeMembership, hasPermission, isModuleEnabled } = useAuth();
  const { prefs } = useUserPreferences();
  const { notify } = useToast();
  const orgId = activeMembership?.organization_id;

  const canReadTasks = isModuleEnabled("tasks") && hasPermission("tasks.read");
  const canWriteTasks = isModuleEnabled("tasks") && hasPermission("tasks.write");
  const canReadProjects =
    isModuleEnabled("projects") && hasPermission("projects.read");

  const [tab, setTab] = useState<"assigned" | "overdue" | "completed" | "projects">(
    "assigned"
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<MyWorkBundle>(
    async () => {
      if (!orgId) return INITIAL_BUNDLE;
      const [myRes, overdueRes, completedRes, projectsRes] = await Promise.all([
        canReadTasks
          ? apiFetch<TaskListResponse>(
              `/api/v1/organizations/${orgId}/tasks?view=my&sort_by=due_at&sort_dir=asc&limit=50`
            )
          : Promise.resolve<TaskListResponse | null>(null),
        canReadTasks
          ? apiFetch<TaskListResponse>(
              `/api/v1/organizations/${orgId}/tasks?view=overdue&sort_by=due_at&sort_dir=asc&limit=50`
            )
          : Promise.resolve<TaskListResponse | null>(null),
        canReadTasks
          ? apiFetch<TaskListResponse>(
              `/api/v1/organizations/${orgId}/tasks?view=completed&sort_by=updated_at&sort_dir=desc&limit=25`
            )
          : Promise.resolve<TaskListResponse | null>(null),
        canReadProjects
          ? apiFetch<PaginatedResponse<ProjectRead>>(
              `/api/v1/organizations/${orgId}/projects?limit=30`
            )
          : Promise.resolve<PaginatedResponse<ProjectRead> | null>(null),
      ]);

      const myId = user?.id;
      const myCompleted = (completedRes?.items ?? []).filter(
        (t) => !myId || t.assignee_user_id === myId
      );
      const myOverdue = (overdueRes?.items ?? []).filter(
        (t) => !myId || t.assignee_user_id === myId
      );

      return {
        myTasks: myRes?.items ?? [],
        overdueTasks: myOverdue,
        completedTasks: myCompleted,
        projects: projectsRes?.items ?? [],
      };
    },
    INITIAL_BUNDLE,
    Boolean(orgId),
    [orgId, canReadTasks, canReadProjects, user?.id]
  );

  useEffect(() => {
    const onMutated = () => reload();
    window.addEventListener(WORKSPACE_MUTATED_EVENT, onMutated);
    return () => window.removeEventListener(WORKSPACE_MUTATED_EVENT, onMutated);
  }, [reload]);

  const completeTask = async (taskId: string) => {
    if (!orgId) return;
    setBusyTaskId(taskId);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/tasks/${taskId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "completed" }),
      });
      notify({ title: "Task completed", tone: "success" });
      reload();
    } catch (err) {
      notify({
        title: "Failed to complete task",
        description: err instanceof ApiClientError ? err.message : undefined,
        tone: "danger",
      });
    } finally {
      setBusyTaskId(null);
    }
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const dueTodayCount = data.myTasks.filter(
    (t) => t.due_at && t.due_at.slice(0, 10) === todayIso
  ).length;

  const activeTaskRows =
    tab === "assigned"
      ? data.myTasks
      : tab === "overdue"
        ? data.overdueTasks
        : data.completedTasks;

  return (
    <AppShell
      title="My Work"
      subtitle="Focused personal queue of assigned tasks, overdue deadlines, and active projects."
      actions={
        canWriteTasks ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            New task
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        {!canReadTasks && !canReadProjects ? (
          <EmptyState
            title="Tasks and Projects are unavailable"
            description="Enable the Tasks or Projects module (or request read permission) to manage your personal work queue here."
            action={
              hasPermission("modules.configure") ? (
                <Link
                  href="/app/modules"
                  className="inline-flex h-9 items-center rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-accent)] px-4 text-xs font-semibold text-[var(--nbos-accent-contrast)]"
                >
                  Configure modules
                </Link>
              ) : undefined
            }
          />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : loading && data.myTasks.length === 0 && data.projects.length === 0 ? (
          <LoadingState label="Loading your personal workspace..." />
        ) : (
          <>
            <MetricStrip
              columnsClass="sm:grid-cols-4"
              items={[
                { label: "Assigned Open", value: data.myTasks.length },
                { label: "Due Today", value: dueTodayCount, tone: "accent" },
                {
                  label: "My Overdue",
                  value: data.overdueTasks.length,
                  tone: data.overdueTasks.length > 0 ? "danger" : "default",
                },
                {
                  label: "Accessible Projects",
                  value: data.projects.length,
                  tone: "success",
                },
              ]}
            />

            <SectionTabs
              ariaLabel="My work views"
              value={tab}
              onChange={setTab}
              tabs={[
                ...(canReadTasks
                  ? [
                      {
                        code: "assigned" as const,
                        label: "Assigned to Me",
                        count: data.myTasks.length,
                      },
                      {
                        code: "overdue" as const,
                        label: "Overdue",
                        count: data.overdueTasks.length,
                      },
                      {
                        code: "completed" as const,
                        label: "Completed",
                        count: data.completedTasks.length,
                      },
                    ]
                  : []),
                ...(canReadProjects
                  ? [
                      {
                        code: "projects" as const,
                        label: "My Projects",
                        count: data.projects.length,
                      },
                    ]
                  : []),
              ]}
            />

            {tab === "projects" ? (
              <PagePanel title="Assigned & Accessible Projects">
                {data.projects.length === 0 ? (
                  <EmptyState
                    title="No assigned projects"
                    description="Projects you own or belong to appear here automatically."
                  />
                ) : (
                  <ul className="divide-y divide-[var(--nbos-border-subtle)]">
                    {data.projects.map((p) => (
                      <li key={p.id} className="space-y-2 py-3.5">
                        <div className="flex items-center justify-between gap-3">
                          <Link
                            href={`/app/projects/${p.id}`}
                            className="flex items-center gap-2 text-sm font-bold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                          >
                            <FolderKanban className="h-4 w-4 text-[var(--nbos-accent)]" aria-hidden="true" />
                            <span>
                              {p.code} — {p.name}
                            </span>
                          </Link>
                          <div className="flex items-center gap-2">
                            <Badge tone={p.status === "completed" ? "success" : "accent"}>
                              {p.status}
                            </Badge>
                            <span className="nbos-mono text-xs font-bold">
                              {p.progress_percent}%
                            </span>
                          </div>
                        </div>
                        <ProgressBar value={p.progress_percent} label={p.name} showValue={false} />
                      </li>
                    ))}
                  </ul>
                )}
              </PagePanel>
            ) : (
              <PagePanel
                title={
                  tab === "assigned"
                    ? "Tasks Assigned to Me"
                    : tab === "overdue"
                      ? "Overdue Tasks"
                      : "Recently Completed"
                }
                action={
                  <Link
                    href="/app/tasks"
                    className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline"
                  >
                    Open full task board →
                  </Link>
                }
              >
                {activeTaskRows.length === 0 ? (
                  <EmptyState
                    title="No tasks in this view"
                    description="Assigned tasks and cross-module follow-ups from CRM and Projects appear here."
                    action={
                      canWriteTasks ? (
                        <Button size="sm" onClick={() => setCreateOpen(true)}>
                          Create task
                        </Button>
                      ) : undefined
                    }
                  />
                ) : (
                  <ul className="divide-y divide-[var(--nbos-border-subtle)]">
                    {activeTaskRows.map((t) => (
                      <li
                        key={t.id}
                        className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/app/tasks/${t.id}`}
                            className="block truncate text-sm font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                          >
                            {t.title}
                          </Link>
                          <p className="mt-0.5 text-xs text-[var(--nbos-ink-muted)]">
                            {t.source_module} · {t.priority} priority
                            {t.due_at
                              ? ` · Due ${formatWorkspaceDate(t.due_at, prefs.dateFormat)}`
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
                                  : "neutral"
                            }
                          >
                            {t.is_overdue ? "overdue" : t.status.replace("_", " ")}
                          </Badge>
                          {canWriteTasks && t.status !== "completed" && (
                            <Button
                              size="sm"
                              variant="secondary"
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
                )}
              </PagePanel>
            )}
          </>
        )}
      </div>

      {orgId && (
        <QuickCreateModal
          kind={createOpen ? "task" : null}
          organizationId={orgId}
          defaultAssigneeUserId={user?.id}
          onClose={() => setCreateOpen(false)}
          onCreated={() => reload()}
        />
      )}
    </AppShell>
  );
}
