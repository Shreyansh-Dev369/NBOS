"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Columns3, List, Plus, Search } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Select, Textarea } from "@/components/ui/form-field";
import { MetricStrip } from "@/components/ui/metric-card";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  MemberRead,
  TaskLabelRead,
  TaskListResponse,
  TaskRead,
} from "@/lib/types";

const TASK_STATUSES = [
  { code: "todo", label: "To Do" },
  { code: "in_progress", label: "In Progress" },
  { code: "in_review", label: "In Review" },
  { code: "completed", label: "Completed" },
  { code: "cancelled", label: "Cancelled" },
] as const;

const VIEW_TABS = [
  { code: "all", label: "All Tasks" },
  { code: "my", label: "My Tasks" },
  { code: "team", label: "Team Tasks" },
  { code: "overdue", label: "Overdue" },
  { code: "completed", label: "Completed" },
] as const;

interface TasksBundle {
  taskPage: TaskListResponse;
  members: MemberRead[];
  labels: TaskLabelRead[];
}

const INITIAL_TASKS_BUNDLE: TasksBundle = {
  taskPage: {
    items: [],
    total: 0,
    limit: 50,
    offset: 0,
    summary: {
      total: 0,
      todo: 0,
      in_progress: 0,
      in_review: 0,
      completed: 0,
      overdue: 0,
    },
  },
  members: [],
  labels: [],
};

function priorityTone(
  priority: string
): "neutral" | "accent" | "warning" | "danger" {
  if (priority === "urgent") return "danger";
  if (priority === "high") return "warning";
  if (priority === "medium") return "accent";
  return "neutral";
}

function statusTone(
  status: string
): "neutral" | "accent" | "success" | "warning" {
  if (status === "completed") return "success";
  if (status === "in_progress" || status === "in_review") return "accent";
  if (status === "cancelled") return "warning";
  return "neutral";
}

export default function TasksPage() {
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;

  const [view, setView] = useState<string>("all");
  const [layoutMode, setLayoutMode] = useState<"list" | "kanban">("list");
  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [sortBy, setSortBy] = useState("created_at");

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("medium");
  const [assigneeId, setAssigneeId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [recurrence, setRecurrence] = useState("");
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const [newLabelName, setNewLabelName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<TasksBundle>(
    async () => {
      const qs = new URLSearchParams({
        view,
        sort_by: sortBy,
        sort_dir: sortBy === "due_at" ? "asc" : "desc",
        limit: "100",
      });
      if (search.trim()) qs.set("search", search.trim());
      if (priorityFilter) qs.set("priority", priorityFilter);

      const [taskPage, labels] = await Promise.all([
        apiFetch<TaskListResponse>(
          `/api/v1/organizations/${orgId}/tasks?${qs.toString()}`
        ),
        apiFetch<TaskLabelRead[]>(
          `/api/v1/organizations/${orgId}/tasks/labels`
        ),
      ]);
      const members = hasPermission("members.read")
        ? await apiFetch<MemberRead[]>(
            `/api/v1/organizations/${orgId}/members`
          )
        : [];
      return { taskPage, members, labels };
    },
    INITIAL_TASKS_BUNDLE,
    Boolean(orgId),
    [orgId, view, priorityFilter, sortBy]
  );

  const canWrite = hasPermission("tasks.write");

  const onCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setSubmitting(true);
    setMutationError(null);
    try {
      await apiFetch<TaskRead>(`/api/v1/organizations/${orgId}/tasks`, {
        method: "POST",
        body: JSON.stringify({
          title,
          description,
          priority,
          assignee_user_id: assigneeId || null,
          due_at: dueDate ? new Date(`${dueDate}T17:00:00Z`).toISOString() : null,
          recurrence_rule: recurrence || null,
          label_ids: selectedLabels,
        }),
      });
      setTitle("");
      setDescription("");
      setPriority("medium");
      setAssigneeId("");
      setDueDate("");
      setRecurrence("");
      setSelectedLabels([]);
      setCreateOpen(false);
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to create task."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const onQuickStatusChange = async (taskId: string, nextStatus: string) => {
    if (!orgId) return;
    setMutationError(null);
    try {
      await apiFetch<TaskRead>(
        `/api/v1/organizations/${orgId}/tasks/${taskId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to update status."
      );
    }
  };

  const onCreateLabel = async () => {
    if (!orgId || !newLabelName.trim()) return;
    setMutationError(null);
    try {
      const created = await apiFetch<TaskLabelRead>(
        `/api/v1/organizations/${orgId}/tasks/labels`,
        {
          method: "POST",
          body: JSON.stringify({ name: newLabelName.trim(), color: "accent" }),
        }
      );
      setNewLabelName("");
      setSelectedLabels((prev) => [...prev, created.id]);
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to add label."
      );
    }
  };

  const columns: TableColumn<TaskRead>[] = [
    {
      key: "title",
      header: "Task",
      render: (t) => (
        <div className="space-y-1">
          <Link
            href={`/app/tasks/${t.id}`}
            className="font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
          >
            {t.title}
          </Link>
          <div className="flex flex-wrap items-center gap-1.5">
            {t.source_module !== "tasks" && (
              <span className="nbos-mono rounded bg-[var(--nbos-surface-2)] px-1.5 py-0.5 text-[10px] uppercase text-[var(--nbos-ink-secondary)]">
                {t.source_module}
              </span>
            )}
            {t.labels.map((lbl) => (
              <Badge key={lbl.id} tone="neutral">
                {lbl.name}
              </Badge>
            ))}
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (t) =>
        canWrite ? (
          <Select
            aria-label={`Status for ${t.title}`}
            value={t.status}
            onChange={(e) => void onQuickStatusChange(t.id, e.target.value)}
            className="h-8 max-w-[148px] text-xs"
          >
            {TASK_STATUSES.map((s) => (
              <option key={s.code} value={s.code}>
                {s.label}
              </option>
            ))}
          </Select>
        ) : (
          <Badge tone={statusTone(t.status)}>{t.status.replace("_", " ")}</Badge>
        ),
    },
    {
      key: "priority",
      header: "Priority",
      render: (t) => <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge>,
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
      align: "right",
      render: (t) =>
        t.due_at ? (
          <span
            className={`nbos-mono text-xs ${
              t.is_overdue
                ? "font-bold text-[var(--nbos-danger)]"
                : "text-[var(--nbos-ink-muted)]"
            }`}
          >
            {new Date(t.due_at).toLocaleDateString()}
            {t.is_overdue ? " (Overdue)" : ""}
          </span>
        ) : (
          <span className="text-xs text-[var(--nbos-ink-muted)]">—</span>
        ),
    },
  ];

  const { summary, items } = data.taskPage;
  const activeError = mutationError ?? error;

  return (
    <AppShell
      title="Task Management"
      subtitle="Shared operational task backbone across workspace operations, CRM follow-ups, and projects."
      actions={
        canWrite ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New task
          </Button>
        ) : null
      }
    >
      <div className="space-y-6">
        {activeError && (
          <ErrorState
            title="Task operation notice"
            message={activeError}
            onRetry={reload}
          />
        )}

        <MetricStrip
          columnsClass="sm:grid-cols-5"
          items={[
            { label: "Total Tasks", value: summary.total },
            { label: "To Do", value: summary.todo },
            { label: "In Progress", value: summary.in_progress, tone: "accent" },
            {
              label: "Overdue",
              value: summary.overdue,
              tone: summary.overdue > 0 ? "danger" : "default",
            },
            { label: "Completed", value: summary.completed, tone: "success" },
          ]}
        />

        {/* Controls Bar */}
        <div className="flex flex-col justify-between gap-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-3 xl:flex-row xl:items-center">
          <div
            className="flex max-w-full flex-wrap gap-1 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-surface-2)] p-1"
            role="tablist"
            aria-label="Task views"
          >
            {VIEW_TABS.map((tab) => (
              <button
                key={tab.code}
                type="button"
                role="tab"
                aria-selected={view === tab.code}
                onClick={() => setView(tab.code)}
                className={`nbos-focusable rounded-[var(--nbos-radius-sm)] px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  view === tab.code
                    ? "bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-primary)] shadow-[0_1px_2px_rgba(17,19,24,0.06)]"
                    : "text-[var(--nbos-ink-secondary)] hover:text-[var(--nbos-ink-primary)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-44">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--nbos-ink-muted)]" />
              <Input
                placeholder="Search tasks..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") reload();
                }}
                className="h-8 pl-8 text-xs"
              />
            </div>
            <div className="w-[128px]">
              <Select
                aria-label="Filter priority"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="h-8 text-xs"
              >
                <option value="">All priorities</option>
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </Select>
            </div>
            <div className="w-[132px]">
              <Select
                aria-label="Sort tasks"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="h-8 text-xs"
              >
                <option value="created_at">Newest first</option>
                <option value="due_at">Due date</option>
                <option value="priority">Priority</option>
              </Select>
            </div>
            <Button variant="secondary" size="sm" onClick={reload}>
              Filter
            </Button>
            <div className="flex overflow-hidden rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)]">
              <button
                type="button"
                aria-label="List view"
                onClick={() => setLayoutMode("list")}
                className={`p-1.5 cursor-pointer ${
                  layoutMode === "list"
                    ? "bg-[var(--nbos-accent-tint)] text-[var(--nbos-accent)]"
                    : "text-[var(--nbos-ink-muted)]"
                }`}
              >
                <List className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Kanban view"
                onClick={() => setLayoutMode("kanban")}
                className={`p-1.5 cursor-pointer ${
                  layoutMode === "kanban"
                    ? "bg-[var(--nbos-accent-tint)] text-[var(--nbos-accent)]"
                    : "text-[var(--nbos-ink-muted)]"
                }`}
              >
                <Columns3 className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* List or Kanban View */}
        {loading ? (
          <LoadingState />
        ) : layoutMode === "list" ? (
          <DataTable
            columns={columns}
            rows={items}
            rowKey={(t) => t.id}
            emptyTitle="No tasks match this view"
            emptyDescription="Create a task to assign work across your team, CRM follow-ups, or projects."
            emptyAction={
              canWrite ? (
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  Create first task
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-5">
            {TASK_STATUSES.map((col) => {
              const colTasks = items.filter((t) => t.status === col.code);
              return (
                <div
                  key={col.code}
                  className="flex flex-col rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)]/70"
                >
                  <div className="flex items-center justify-between border-b border-[var(--nbos-border-subtle)] px-3.5 py-2.5">
                    <span className="text-xs font-bold uppercase tracking-[0.04em]">
                      {col.label}
                    </span>
                    <span className="nbos-mono rounded bg-[var(--nbos-surface-1)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--nbos-ink-muted)]">
                      {colTasks.length}
                    </span>
                  </div>
                  <div className="space-y-2.5 p-2.5">
                    {colTasks.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[var(--nbos-ink-muted)]">
                        Empty
                      </p>
                    ) : (
                      colTasks.map((t) => (
                        <div
                          key={t.id}
                          className="space-y-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-3 shadow-[var(--nbos-shadow-card)]"
                        >
                          <Link
                            href={`/app/tasks/${t.id}`}
                            className="block text-xs font-semibold hover:text-[var(--nbos-accent)] hover:underline"
                          >
                            {t.title}
                          </Link>
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <Badge tone={priorityTone(t.priority)}>
                              {t.priority}
                            </Badge>
                            {t.is_overdue && (
                              <span className="nbos-mono text-[10px] font-bold text-[var(--nbos-danger)]">
                                OVERDUE
                              </span>
                            )}
                          </div>
                          {t.assignee_name && (
                            <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                              {t.assignee_name}
                            </p>
                          )}
                          {canWrite && (
                            <Select
                              aria-label={`Move ${t.title}`}
                              value={t.status}
                              onChange={(e) =>
                                void onQuickStatusChange(t.id, e.target.value)
                              }
                              className="h-7 text-[11px]"
                            >
                              {TASK_STATUSES.map((s) => (
                                <option key={s.code} value={s.code}>
                                  {s.label}
                                </option>
                              ))}
                            </Select>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Task Dialog */}
      <Dialog
        open={createOpen}
        title="Create Task"
        description="Assign work to a team member with priority, due date, and optional recurrence."
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={(e) => void onCreateTask(e)} className="space-y-4">
          <FormField label="Title" htmlFor="task-title" required>
            <Input
              id="task-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Finalize Q1 vendor audit"
            />
          </FormField>

          <FormField label="Description" htmlFor="task-desc">
            <Textarea
              id="task-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Context, acceptance checklist, or links..."
            />
          </FormField>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Priority" htmlFor="task-priority">
              <Select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </FormField>

            <FormField label="Due Date" htmlFor="task-due">
              <Input
                id="task-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </FormField>

            <FormField label="Assignee" htmlFor="task-assignee">
              <Select
                id="task-assignee"
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
              >
                <option value="">Unassigned</option>
                {data.members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.full_name} ({m.role_name})
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label="Recurrence" htmlFor="task-recur">
              <Select
                id="task-recur"
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value)}
              >
                <option value="">One-time</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </Select>
            </FormField>
          </div>

          <div className="space-y-2 border-t border-[var(--nbos-border-subtle)] pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--nbos-ink-secondary)]">
              Labels
            </p>
            <div className="flex flex-wrap gap-1.5">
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
                    className={`rounded border px-2 py-0.5 text-xs font-medium cursor-pointer ${
                      active
                        ? "border-[var(--nbos-accent)] bg-[var(--nbos-accent-tint)] text-[var(--nbos-accent)]"
                        : "border-[var(--nbos-border-subtle)] text-[var(--nbos-ink-secondary)]"
                    }`}
                  >
                    {lbl.name}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="New label name..."
                value={newLabelName}
                onChange={(e) => setNewLabelName(e.target.value)}
                className="h-8 text-xs"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void onCreateLabel()}
              >
                Add label
              </Button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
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
