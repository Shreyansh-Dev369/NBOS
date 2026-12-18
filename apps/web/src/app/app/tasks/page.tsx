"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns3,
  ListChecks,
  Plus,
  Tag,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import { useUserPreferences } from "@/lib/preferences-context";
import {
  PRIORITIES,
  TASK_STATUSES,
  VALID_TASK_TRANSITIONS,
  formatEnumLabel,
  formatOrgDisplayDate,
  isoToOrgDateKey,
  orgDateInputToDueIso,
  todayOrgDateKey,
} from "@/lib/project-task-utils";
import type {
  MemberRead,
  OrganizationRead,
  PaginatedResponse,
  ProjectDetailRead,
  ProjectRead,
  TaskLabelRead,
  TaskListResponse,
  TaskRead,
} from "@/lib/types";
import { AppShell } from "@/components/shell/app-shell";
import { emitWorkspaceMutated } from "@/components/shell/quick-create-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import {
  FormField,
  Input,
  Select,
  Textarea,
  ValidationMessage,
} from "@/components/ui/form-field";
import { TintedMetricCard } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { Pagination } from "@/components/ui/pagination";
import { SearchField } from "@/components/ui/search-field";
import { SectionTabs } from "@/components/ui/section-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";
import { useToast } from "@/components/ui/toast";
import {
  ModuleAccessGuard,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";

type LayoutMode = "list" | "kanban" | "calendar";

const PAGE_SIZE = 20;

const KANBAN_COLUMNS: { code: string; label: string }[] = [
  { code: "todo", label: "To Do" },
  { code: "in_progress", label: "In Progress" },
  { code: "in_review", label: "In Review" },
  { code: "blocked", label: "Blocked" },
  { code: "completed", label: "Completed" },
];

export default function TasksPage() {
  return (
    <ModuleAccessGuard
      moduleCode="tasks"
      moduleName="Tasks"
      permission="tasks.read"
      loadingLabel="Loading tasks workspace..."
    >
      <TasksWorkspaceInner />
    </ModuleAccessGuard>
  );
}

function TasksWorkspaceInner() {
  const { activeOrgId, hasPermission, isModuleEnabled } = useAuth();
  const { prefs } = useUserPreferences();
  const toast = useToast();
  const orgId = activeOrgId ?? "";

  const canWrite = hasPermission("tasks.write");
  const canReadMembers = hasPermission("members.read");
  const canReadProjects =
    isModuleEnabled("projects") && hasPermission("projects.read");

  const [view, setView] = useState<string>("all");
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("list");
  const [page, setPage] = useState(1);

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [creatorFilter, setCreatorFilter] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [labelFilter, setLabelFilter] = useState("");
  const [dueFrom, setDueFrom] = useState("");
  const [dueTo, setDueTo] = useState("");
  const [sortBy, setSortBy] = useState("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  // Calendar state
  const [calMonth, setCalMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  // Optimistic / Drag state
  const [optimisticStatuses, setOptimisticStatuses] = useState<
    Record<string, string>
  >({});
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("medium");
  const [assigneeId, setAssigneeId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [milestoneId, setMilestoneId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [estHours, setEstHours] = useState("");
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const [newLabelName, setNewLabelName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const effectiveLimit = layoutMode === "list" ? PAGE_SIZE : 200;
  const effectiveOffset = layoutMode === "list" ? (page - 1) * PAGE_SIZE : 0;

  const { data, loading, error, reload } = useAsyncResource<{
    org: OrganizationRead | null;
    taskPage: TaskListResponse;
    labels: TaskLabelRead[];
    members: MemberRead[];
    projects: ProjectRead[];
  }>(
    async () => {
      const qs = new URLSearchParams();
      qs.set("view", view);
      qs.set("sort_by", sortBy);
      qs.set("sort_dir", sortDir);
      qs.set("limit", String(effectiveLimit));
      qs.set("offset", String(effectiveOffset));
      if (statusFilter) qs.set("status", statusFilter);
      if (priorityFilter) qs.set("priority", priorityFilter);
      if (assigneeFilter) qs.set("assignee_id", assigneeFilter);
      if (creatorFilter) qs.set("creator_id", creatorFilter);
      if (projectFilter) qs.set("project_id", projectFilter);
      if (labelFilter) qs.set("label_id", labelFilter);
      if (dueFrom) qs.set("due_from", dueFrom);
      if (dueTo) qs.set("due_to", dueTo);
      if (search.trim()) qs.set("search", search.trim());

      const [org, taskPage, labels, membersPage, projectsPage] =
        await Promise.all([
          apiFetch<OrganizationRead>(`/api/v1/organizations/${orgId}`).catch(
            () => null
          ),
          apiFetch<TaskListResponse>(
            `/api/v1/organizations/${orgId}/tasks?${qs.toString()}`
          ),
          apiFetch<TaskLabelRead[]>(
            `/api/v1/organizations/${orgId}/tasks/labels`
          ).catch(() => []),
          canReadMembers
            ? apiFetch<MemberRead[] | PaginatedResponse<MemberRead>>(
                `/api/v1/organizations/${orgId}/members`
              ).catch(() => null)
            : Promise.resolve(null),
          canReadProjects
            ? apiFetch<PaginatedResponse<ProjectRead>>(
                `/api/v1/organizations/${orgId}/projects?limit=100`
              ).catch(() => null)
            : Promise.resolve(null),
        ]);

      return {
        org,
        taskPage,
        labels: labels ?? [],
        members: Array.isArray(membersPage)
          ? membersPage
          : (membersPage?.items ?? []),
        projects: projectsPage?.items ?? [],
      };
    },
    {
      org: null,
      taskPage: {
        items: [],
        total: 0,
        limit: PAGE_SIZE,
        offset: 0,
        summary: {
          total: 0,
          todo: 0,
          in_progress: 0,
          in_review: 0,
          blocked: 0,
          completed: 0,
          cancelled: 0,
          overdue: 0,
          due_today: 0,
          upcoming: 0,
        },
      },
      labels: [],
      members: [],
      projects: [],
    },
    Boolean(orgId),
    [
      orgId,
      view,
      layoutMode,
      page,
      sortBy,
      sortDir,
      statusFilter,
      priorityFilter,
      assigneeFilter,
      creatorFilter,
      projectFilter,
      labelFilter,
      dueFrom,
      dueTo,
      search,
      canReadMembers,
      canReadProjects,
    ]
  );

  // Load milestones dynamically when choosing a project inside Create Task Modal
  const { data: selectedProjectDetail } = useAsyncResource<ProjectDetailRead | null>(
    async () =>
      apiFetch<ProjectDetailRead>(
        `/api/v1/organizations/${orgId}/projects/${projectId}`
      ).catch(() => null),
    null,
    Boolean(createOpen && orgId && projectId && canReadProjects),
    [createOpen, orgId, projectId, canReadProjects]
  );

  const orgTz = data.org?.timezone ?? "UTC";
  const tasks = data.taskPage.items.map((t) =>
    optimisticStatuses[t.id] ? { ...t, status: optimisticStatuses[t.id]! } : t
  );
  const counts = data.taskPage.summary;

  const resetFilters = () => {
    setSearch("");
    setStatusFilter("");
    setPriorityFilter("");
    setAssigneeFilter("");
    setCreatorFilter("");
    setProjectFilter("");
    setLabelFilter("");
    setDueFrom("");
    setDueTo("");
    setSortBy("created_at");
    setSortDir("desc");
    setPage(1);
  };

  const hasFilters = Boolean(
    search.trim() ||
      statusFilter ||
      priorityFilter ||
      assigneeFilter ||
      creatorFilter ||
      projectFilter ||
      labelFilter ||
      dueFrom ||
      dueTo
  );

  const handleStatusChange = async (taskId: string, newStatus: string) => {
    const target = data.taskPage.items.find((t) => t.id === taskId);
    if (!target || target.status === newStatus) return;

    // Optimistic update with explicit rollback on rejection
    setOptimisticStatuses((prev) => ({ ...prev, [taskId]: newStatus }));
    setBusyTaskId(taskId);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/tasks/${taskId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus }),
      });
      toast.success("Task updated", formatEnumLabel(newStatus));
      emitWorkspaceMutated();
      reload();
    } catch (err) {
      toast.error(
        "Status transition blocked",
        err instanceof ApiClientError ? err.message : "Could not update status."
      );
    } finally {
      setOptimisticStatuses((prev) => {
        const next = { ...prev };
        delete next[taskId];
        return next;
      });
      setBusyTaskId(null);
    }
  };

  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    setMutationError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/tasks`, {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          priority,
          assignee_user_id: assigneeId || null,
          project_id: projectId || null,
          milestone_id: milestoneId || null,
          start_date: startDate || null,
          due_at: orgDateInputToDueIso(dueDate, orgTz),
          estimated_hours: estHours.trim() || null,
          label_ids: selectedLabels,
        }),
      });
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      setPriority("medium");
      setAssigneeId("");
      setProjectId("");
      setMilestoneId("");
      setStartDate("");
      setDueDate("");
      setEstHours("");
      setSelectedLabels([]);
      toast.success("Task created", "Added to workspace task stream.");
      emitWorkspaceMutated();
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Could not create task."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateLabel = async () => {
    const cleaned = newLabelName.trim();
    if (!cleaned) return;
    try {
      const created = await apiFetch<TaskLabelRead>(
        `/api/v1/organizations/${orgId}/tasks/labels`,
        {
          method: "POST",
          body: JSON.stringify({ name: cleaned, color: "#0f766e" }),
        }
      );
      setNewLabelName("");
      setSelectedLabels((prev) => [...prev, created.id]);
      reload();
    } catch (err) {
      toast.error(
        "Label creation failed",
        err instanceof ApiClientError ? err.message : "Could not add label."
      );
    }
  };

  const columns: TableColumn<TaskRead>[] = [
    {
      key: "title",
      header: "Task",
      render: (t) => (
        <div className="min-w-[210px] space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              href={`/app/tasks/${t.id}`}
              className="nbos-focusable font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
            >
              {t.title}
            </Link>
            {(t.subtask_count ?? 0) > 0 && (
              <Badge tone="neutral">
                {t.completed_subtask_count ?? 0}/{t.subtask_count} subtasks
              </Badge>
            )}
            {t.is_blocked_by_dependencies && (
              <Badge tone="danger">blocked</Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--nbos-ink-muted)]">
            {t.project_code && t.project_id ? (
              <Link
                href={`/app/projects/${t.project_id}`}
                className="font-medium text-[var(--nbos-accent)] hover:underline"
              >
                {t.project_code}
              </Link>
            ) : (
              <span>{t.source_module}</span>
            )}
            {t.milestone_title && <span>· {t.milestone_title}</span>}
            {t.labels.map((lbl) => (
              <span
                key={lbl.id}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--nbos-border-subtle)] px-1.5 py-0.2 text-[10px]"
              >
                <Tag className="h-2.5 w-2.5" aria-hidden="true" />
                {lbl.name}
              </span>
            ))}
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (t) => (
        <div className="flex items-center gap-1.5">
          <Badge tone={t.is_overdue ? "danger" : getStatusBadgeTone(t.status)}>
            {t.is_overdue ? "overdue" : formatEnumLabel(t.status)}
          </Badge>
        </div>
      ),
    },
    {
      key: "priority",
      header: "Priority",
      render: (t) => (
        <Badge tone={getStatusBadgeTone(t.priority)}>{t.priority}</Badge>
      ),
    },
    {
      key: "assignee",
      header: "Assignee",
      render: (t) => (
        <span className="text-xs text-[var(--nbos-ink-secondary)]">
          {t.assignee_name || "Unassigned"}
        </span>
      ),
    },
    {
      key: "due",
      header: "Due Date",
      render: (t) => (
        <span
          className={`nbos-mono text-xs ${
            t.is_overdue
              ? "font-semibold text-[var(--nbos-danger)]"
              : "text-[var(--nbos-ink-secondary)]"
          }`}
        >
          {t.due_at
            ? formatOrgDisplayDate(t.due_at, prefs.dateFormat, orgTz)
            : "—"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Update",
      align: "right",
      render: (t) => {
        const nextAllowed = VALID_TASK_TRANSITIONS[t.status] ?? [];
        if (!canWrite) {
          return (
            <Link href={`/app/tasks/${t.id}`}>
              <Button size="sm" variant="secondary">
                View
              </Button>
            </Link>
          );
        }
        return (
          <div className="flex justify-end gap-1.5">
            <Select
              aria-label={`Change status for ${t.title}`}
              value={t.status}
              disabled={busyTaskId === t.id}
              onChange={(e) => void handleStatusChange(t.id, e.target.value)}
              className="h-8 !w-auto min-w-[125px] text-[11px]"
            >
              <option value={t.status}>{formatEnumLabel(t.status)}</option>
              {nextAllowed.map((ns) => (
                <option key={ns} value={ns}>
                  → {formatEnumLabel(ns)}
                </option>
              ))}
            </Select>
          </div>
        );
      },
    },
  ];

  // Calendar grid helper computed from calMonth
  const calYear = calMonth.getFullYear();
  const calMonthIdx = calMonth.getMonth();
  const firstDayWeekday = new Date(calYear, calMonthIdx, 1).getDay();
  const daysInMonth = new Date(calYear, calMonthIdx + 1, 0).getDate();
  const monthLabel = calMonth.toLocaleString("en-US", {
    month: "long",
    year: "numeric",
  });
  const todayKey = todayOrgDateKey(orgTz);

  const tasksByDay = new Map<string, TaskRead[]>();
  for (const t of tasks) {
    const k = isoToOrgDateKey(t.due_at, orgTz);
    if (!k) continue;
    const bucket = tasksByDay.get(k);
    if (bucket) {
      bucket.push(t);
    } else {
      tasksByDay.set(k, [t]);
    }
  }

  return (
    <AppShell
      title="Tasks"
      subtitle="Individual workstreams, team execution boards, dependency controls, and schedule tracking."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={layoutMode === "list" ? "primary" : "secondary"}
            onClick={() => setLayoutMode("list")}
          >
            <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
            List view
          </Button>
          <Button
            size="sm"
            variant={layoutMode === "kanban" ? "primary" : "secondary"}
            onClick={() => setLayoutMode("kanban")}
          >
            <Columns3 className="h-3.5 w-3.5" aria-hidden="true" />
            Kanban view
          </Button>
          <Button
            size="sm"
            variant={layoutMode === "calendar" ? "primary" : "secondary"}
            onClick={() => setLayoutMode("calendar")}
          >
            <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Calendar view
          </Button>
          {canWrite && (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New task
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <TintedMetricCard
            label="Visible Tasks"
            value={counts.total}
            sublabel={`${counts.todo} to do · ${counts.in_progress} active`}
            tint="ice"
            icon={<ListChecks className="h-4 w-4" aria-hidden="true" />}
          />
          <TintedMetricCard
            label="Due Today"
            value={counts.due_today ?? 0}
            sublabel={`${counts.upcoming ?? 0} due in next 7d`}
            tint="slate"
            icon={<CalendarIcon className="h-4 w-4" aria-hidden="true" />}
          />
          <TintedMetricCard
            label="Overdue"
            value={counts.overdue}
            sublabel="Open tasks past deadline"
            tint={counts.overdue > 0 ? "sand" : "sage"}
            icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
          />
          <TintedMetricCard
            label="Blocked / Review"
            value={(counts.blocked ?? 0) + counts.in_review}
            sublabel={`${counts.blocked ?? 0} blocked · ${counts.in_review} review`}
            tint="neutral"
          />
          <TintedMetricCard
            label="Completed"
            value={counts.completed}
            sublabel={`${counts.cancelled ?? 0} cancelled`}
            tint="sage"
            icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
          />
        </div>

        <SectionTabs
          ariaLabel="Task workspace queues"
          value={view}
          onChange={(v) => {
            setView(v);
            setPage(1);
          }}
          tabs={[
            { code: "all", label: "All visible" },
            { code: "my", label: "My tasks" },
            { code: "assigned", label: "Assigned" },
            { code: "created_by_me", label: "Created by me" },
            { code: "upcoming", label: "Upcoming", count: counts.upcoming },
            { code: "overdue", label: "Overdue", count: counts.overdue },
            { code: "attention", label: "Needs attention" },
            { code: "completed", label: "Completed", count: counts.completed },
          ]}
        />

        <PagePanel
          title="Filter & Sort Tasks"
          action={
            hasFilters ? (
              <Button size="sm" variant="ghost" onClick={resetFilters}>
                Clear filters
              </Button>
            ) : undefined
          }
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <SearchField
                aria-label="Search tasks"
                placeholder="Search title or description..."
                value={search}
                onChange={(val) => {
                  setSearch(val);
                  setPage(1);
                }}
                className="min-w-[260px] flex-1 basis-[260px]"
              />
              <Select
                aria-label="Filter status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 !w-auto min-w-[130px]"
              >
                <option value="">All statuses</option>
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {formatEnumLabel(s)}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Filter priority"
                value={priorityFilter}
                onChange={(e) => {
                  setPriorityFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 !w-auto min-w-[130px]"
              >
                <option value="">All priorities</option>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p} priority
                  </option>
                ))}
              </Select>
              {data.projects.length > 0 && (
                <Select
                  aria-label="Filter by project"
                  value={projectFilter}
                  onChange={(e) => {
                    setProjectFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 !w-auto min-w-[160px]"
                >
                  <option value="">All projects</option>
                  {data.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                </Select>
              )}
              {data.members.length > 0 && (
                <>
                  <Select
                    aria-label="Filter assignee"
                    value={assigneeFilter}
                    onChange={(e) => {
                      setAssigneeFilter(e.target.value);
                      setPage(1);
                    }}
                    className="h-9 !w-auto min-w-[145px]"
                  >
                    <option value="">Any assignee</option>
                    {data.members.map((m) => (
                      <option key={m.user_id} value={m.user_id}>
                        Assignee: {m.full_name}
                      </option>
                    ))}
                  </Select>
                  <Select
                    aria-label="Filter creator"
                    value={creatorFilter}
                    onChange={(e) => {
                      setCreatorFilter(e.target.value);
                      setPage(1);
                    }}
                    className="h-9 !w-auto min-w-[145px]"
                  >
                    <option value="">Any creator</option>
                    {data.members.map((m) => (
                      <option key={m.user_id} value={m.user_id}>
                        Creator: {m.full_name}
                      </option>
                    ))}
                  </Select>
                </>
              )}
              {data.labels.length > 0 && (
                <Select
                  aria-label="Filter label"
                  value={labelFilter}
                  onChange={(e) => {
                    setLabelFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 !w-auto min-w-[130px]"
                >
                  <option value="">All labels</option>
                  {data.labels.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </Select>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  aria-label="Due from date"
                  type="date"
                  value={dueFrom}
                  onChange={(e) => {
                    setDueFrom(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 !w-auto"
                />
                <span className="text-xs text-[var(--nbos-ink-muted)]">to</span>
                <Input
                  aria-label="Due to date"
                  type="date"
                  value={dueTo}
                  onChange={(e) => {
                    setDueTo(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 !w-auto"
                />
              </div>
              <div className="flex items-center gap-2">
                <Select
                  aria-label="Sort tasks by"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="h-9 !w-auto min-w-[135px]"
                >
                  <option value="created_at">Created date</option>
                  <option value="updated_at">Updated date</option>
                  <option value="due_at">Due date</option>
                  <option value="priority">Priority</option>
                  <option value="status">Status</option>
                </Select>
                <Select
                  aria-label="Sort direction"
                  value={sortDir}
                  onChange={(e) =>
                    setSortDir(e.target.value as "asc" | "desc")
                  }
                  className="h-9 !w-auto min-w-[95px]"
                >
                  <option value="desc">Desc</option>
                  <option value="asc">Asc</option>
                </Select>
              </div>
            </div>
          </div>
        </PagePanel>

        {loading ? (
          <LoadingState label="Loading workspace tasks..." />
        ) : error ? (
          <ErrorState
            title="Could not load tasks"
            message={error}
            onRetry={reload}
          />
        ) : layoutMode === "list" ? (
          tasks.length === 0 ? (
            <EmptyState
              title="No matching tasks"
              description={
                hasFilters
                  ? "No tasks matched the active search or filters."
                  : "Create a task or switch queues to view active work."
              }
              action={
                hasFilters ? (
                  <Button variant="secondary" onClick={resetFilters}>
                    Reset filters
                  </Button>
                ) : canWrite ? (
                  <Button onClick={() => setCreateOpen(true)}>
                    Create first task
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <PagePanel title="Task List" subtitle={`Showing ${tasks.length} of ${data.taskPage.total} tasks`}>
              <DataTable
                rows={tasks}
                columns={columns}
                rowKey={(t) => t.id}
                emptyTitle="No tasks found"
                emptyDescription="Try clearing filters."
              />
              <Pagination
                page={page}
                totalPages={Math.max(
                  1,
                  Math.ceil(data.taskPage.total / PAGE_SIZE)
                )}
                totalItems={data.taskPage.total}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
              />
            </PagePanel>
          )
        ) : layoutMode === "kanban" ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            {KANBAN_COLUMNS.map((col) => {
              const colTasks = tasks.filter((t) => t.status === col.code);
              return (
                <div
                  key={col.code}
                  onDragOver={(e) => {
                    if (canWrite) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (canWrite && draggingTaskId) {
                      void handleStatusChange(draggingTaskId, col.code);
                      setDraggingTaskId(null);
                    }
                  }}
                  className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-3"
                >
                  <div className="mb-3 flex items-center justify-between border-b border-[var(--nbos-border-subtle)] pb-2">
                    <h2 className="text-xs font-bold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
                      {col.label}
                    </h2>
                    <Badge tone={getStatusBadgeTone(col.code)}>
                      {colTasks.length}
                    </Badge>
                  </div>
                  <div className="space-y-2.5">
                    {colTasks.length === 0 ? (
                      <p className="py-4 text-center text-xs text-[var(--nbos-ink-muted)]">
                        No tasks
                      </p>
                    ) : (
                      colTasks.map((t) => {
                        const allowedNext = VALID_TASK_TRANSITIONS[t.status] ?? [];
                        return (
                          <div
                            key={t.id}
                            draggable={canWrite}
                            onDragStart={() => setDraggingTaskId(t.id)}
                            onDragEnd={() => setDraggingTaskId(null)}
                            className="space-y-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)]/70 p-3 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <Link
                                href={`/app/tasks/${t.id}`}
                                className="font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                              >
                                {t.title}
                              </Link>
                              <Badge tone={getStatusBadgeTone(t.priority)}>
                                {t.priority}
                              </Badge>
                            </div>
                            <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                              {t.project_code ? `${t.project_code} · ` : ""}
                              {t.assignee_name || "Unassigned"}
                              {t.due_at
                                ? ` · ${formatOrgDisplayDate(t.due_at, prefs.dateFormat, orgTz)}`
                                : ""}
                            </p>
                            {canWrite && (
                              <Select
                                aria-label={`Move ${t.title}`}
                                value={t.status}
                                disabled={busyTaskId === t.id}
                                onChange={(e) =>
                                  void handleStatusChange(t.id, e.target.value)
                                }
                                className="h-8 text-[11px]"
                              >
                                <option value={t.status}>
                                  {formatEnumLabel(t.status)}
                                </option>
                                {allowedNext.map((ns) => (
                                  <option key={ns} value={ns}>
                                    → {formatEnumLabel(ns)}
                                  </option>
                                ))}
                              </Select>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <PagePanel
            title={`Due Date Calendar — ${monthLabel}`}
            subtitle={`Aligned to organization timezone (${orgTz}). Showing tasks matching current filters.`}
            action={
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label="Previous month"
                  onClick={() =>
                    setCalMonth(new Date(calYear, calMonthIdx - 1, 1))
                  }
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const now = new Date();
                    setCalMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  }}
                >
                  Today
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label="Next month"
                  onClick={() =>
                    setCalMonth(new Date(calYear, calMonthIdx + 1, 1))
                  }
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            }
          >
            <div className="overflow-x-auto">
              <div className="min-w-[680px]">
                <div className="grid grid-cols-7 border-b border-[var(--nbos-border-subtle)] pb-2 text-center text-[11px] font-bold uppercase text-[var(--nbos-ink-muted)]">
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                    (wd) => (
                      <div key={wd}>{wd}</div>
                    )
                  )}
                </div>
                <div className="grid grid-cols-7 gap-px bg-[var(--nbos-border-subtle)]">
                  {Array.from({ length: firstDayWeekday }).map((_, idx) => (
                    <div
                      key={`pad-${idx}`}
                      className="min-h-[96px] bg-[var(--nbos-bg-canvas)]/50 p-1.5"
                    />
                  ))}
                  {Array.from({ length: daysInMonth }).map((_, idx) => {
                    const dayNum = idx + 1;
                    const mmStr = String(calMonthIdx + 1).padStart(2, "0");
                    const ddStr = String(dayNum).padStart(2, "0");
                    const dayKey = `${calYear}-${mmStr}-${ddStr}`;
                    const dayTasks = tasksByDay.get(dayKey) ?? [];
                    const isToday = dayKey === todayKey;
                    return (
                      <div
                        key={dayKey}
                        className={`min-h-[96px] bg-[var(--nbos-surface-1)] p-1.5 ${
                          isToday ? "ring-1 ring-inset ring-[var(--nbos-accent)]" : ""
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between text-[11px]">
                          <span
                            className={`nbos-mono font-semibold ${
                              isToday
                                ? "text-[var(--nbos-accent)]"
                                : "text-[var(--nbos-ink-secondary)]"
                            }`}
                          >
                            {dayNum}
                          </span>
                          {dayTasks.length > 0 && (
                            <span className="text-[10px] text-[var(--nbos-ink-muted)]">
                              {dayTasks.length}
                            </span>
                          )}
                        </div>
                        <div className="space-y-1">
                          {dayTasks.slice(0, 3).map((dt) => (
                            <Link
                              key={dt.id}
                              href={`/app/tasks/${dt.id}`}
                              className={`block truncate rounded-[var(--nbos-radius-xs)] border px-1.5 py-0.5 text-[10px] font-medium hover:underline ${
                                dt.is_overdue
                                  ? "border-[var(--nbos-danger-border)] bg-[var(--nbos-danger-tint)] text-[var(--nbos-danger)]"
                                  : dt.status === "completed"
                                    ? "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[var(--nbos-ink-muted)] line-through"
                                    : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[var(--nbos-ink-primary)]"
                              }`}
                            >
                              {dt.title}
                            </Link>
                          ))}
                          {dayTasks.length > 3 && (
                            <span className="block text-[10px] text-[var(--nbos-ink-muted)]">
                              +{dayTasks.length - 3} more
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </PagePanel>
        )}
      </div>

      {/* Create Task Dialog */}
      <Dialog
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setMutationError(null);
        }}
        size="lg"
        title="Create Task"
      >
        <form onSubmit={(e) => void handleCreateTask(e)} className="space-y-4">
          <FormField label="Task Title" htmlFor="tk-title" required>
            <Input
              id="tk-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              minLength={2}
              placeholder="Finalize enterprise deployment checklist"
            />
          </FormField>
          <FormField label="Description" htmlFor="tk-desc">
            <Textarea
              id="tk-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Execution steps, owners, and acceptance criteria..."
            />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Priority" htmlFor="tk-prio">
              <Select
                id="tk-prio"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </FormField>
            <FormField label="Estimated Hours" htmlFor="tk-hours">
              <Input
                id="tk-hours"
                type="number"
                min="0"
                step="0.25"
                value={estHours}
                onChange={(e) => setEstHours(e.target.value)}
                placeholder="4.0"
              />
            </FormField>
            <FormField label="Start Date" htmlFor="tk-start">
              <Input
                id="tk-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </FormField>
            <FormField label="Due Date" htmlFor="tk-due">
              <Input
                id="tk-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </FormField>
            {data.members.length > 0 && (
              <FormField label="Assignee" htmlFor="tk-assignee">
                <Select
                  id="tk-assignee"
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                >
                  <option value="">Unassigned</option>
                  {data.members.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.full_name}
                    </option>
                  ))}
                </Select>
              </FormField>
            )}
            {data.projects.length > 0 && (
              <FormField label="Project (Optional)" htmlFor="tk-proj">
                <Select
                  id="tk-proj"
                  value={projectId}
                  onChange={(e) => {
                    setProjectId(e.target.value);
                    setMilestoneId("");
                  }}
                >
                  <option value="">Standalone task</option>
                  {data.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            )}
            {projectId && (selectedProjectDetail?.milestones.length ?? 0) > 0 && (
              <FormField label="Milestone (Optional)" htmlFor="tk-ms">
                <Select
                  id="tk-ms"
                  value={milestoneId}
                  onChange={(e) => setMilestoneId(e.target.value)}
                >
                  <option value="">No milestone</option>
                  {selectedProjectDetail?.milestones.map((ms) => (
                    <option key={ms.id} value={ms.id}>
                      {ms.title}
                    </option>
                  ))}
                </Select>
              </FormField>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-[var(--nbos-ink-secondary)]">
              Labels
            </p>
            <div className="flex flex-wrap gap-2">
              {data.labels.map((lbl) => {
                const active = selectedLabels.includes(lbl.id);
                return (
                  <button
                    key={lbl.id}
                    type="button"
                    onClick={() =>
                      setSelectedLabels((prev) =>
                        active
                          ? prev.filter((id) => id !== lbl.id)
                          : [...prev, lbl.id]
                      )
                    }
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium cursor-pointer ${
                      active
                        ? "border-[var(--nbos-accent)] bg-[var(--nbos-accent-tint)] text-[var(--nbos-accent)]"
                        : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[var(--nbos-ink-secondary)]"
                    }`}
                  >
                    {lbl.name}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2">
              <Input
                aria-label="New label name"
                value={newLabelName}
                onChange={(e) => setNewLabelName(e.target.value)}
                placeholder="New label name..."
                className="max-w-[200px]"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => void handleCreateLabel()}
              >
                Add label
              </Button>
            </div>
          </div>

          <ValidationMessage message={mutationError ?? undefined} />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Create task
            </Button>
          </div>
        </form>
      </Dialog>
    </AppShell>
  );
}
