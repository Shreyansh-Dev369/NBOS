"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  GitBranch,
  Link2,
  Plus,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import { useUserPreferences } from "@/lib/preferences-context";
import {
  PRIORITIES,
  VALID_TASK_TRANSITIONS,
  formatEnumLabel,
  formatOrgDisplayDate,
  isoToOrgDateKey,
  orgDateInputToDueIso,
} from "@/lib/project-task-utils";
import type {
  MemberRead,
  OrganizationRead,
  PaginatedResponse,
  ProjectDetailRead,
  ProjectRead,
  TaskDetailRead,
  TaskListResponse,
  TaskRead,
} from "@/lib/types";
import { AppShell } from "@/components/shell/app-shell";
import { emitWorkspaceMutated } from "@/components/shell/quick-create-modal";
import { Badge } from "@/components/ui/badge";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import {
  FormField,
  Input,
  Select,
  Textarea,
  ValidationMessage,
} from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { useToast } from "@/components/ui/toast";
import {
  ModuleAccessGuard,
  formatDisplayDateTime,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";

export default function TaskDetailPage() {
  return (
    <ModuleAccessGuard
      moduleCode="tasks"
      moduleName="Task Details"
      permission="tasks.read"
      loadingLabel="Loading task details..."
    >
      <TaskDetailInner />
    </ModuleAccessGuard>
  );
}

function TaskDetailInner() {
  const params = useParams<{ taskId: string }>();
  const router = useRouter();
  const { activeOrgId, user, hasPermission, isModuleEnabled } = useAuth();
  const { prefs } = useUserPreferences();
  const toast = useToast();
  const orgId = activeOrgId ?? "";
  const taskId = params.taskId;

  const canWrite = hasPermission("tasks.write");
  const canDelete = hasPermission("tasks.delete");
  const canReadMembers = hasPermission("members.read");
  const canReadProjects =
    isModuleEnabled("projects") && hasPermission("projects.read");

  // Local editable drafts synced on load via reset callbacks
  const [editOpen, setEditOpen] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [descDraft, setDescDraft] = useState("");
  const [prioDraft, setPrioDraft] = useState("medium");
  const [assigneeDraft, setAssigneeDraft] = useState("");
  const [projectDraft, setProjectDraft] = useState("");
  const [milestoneDraft, setMilestoneDraft] = useState("");
  const [startDraft, setStartDraft] = useState("");
  const [dueDraft, setDueDraft] = useState("");
  const [hoursDraft, setHoursDraft] = useState("");

  // Subtask form
  const [subtaskTitle, setSubtaskTitle] = useState("");
  const [subtaskAssignee, setSubtaskAssignee] = useState("");

  // Dependency add
  const [blockerTaskId, setBlockerTaskId] = useState("");

  // Comment create/edit
  const [commentBody, setCommentBody] = useState("");
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentBody, setEditingCommentBody] = useState("");

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<{
    org: OrganizationRead | null;
    task: TaskDetailRead | null;
    candidates: TaskRead[];
    members: MemberRead[];
    projects: ProjectRead[];
  }>(
    async () => {
      const [org, task, listRes, membersRes, projectsRes] = await Promise.all([
        apiFetch<OrganizationRead>(`/api/v1/organizations/${orgId}`).catch(
          () => null
        ),
        apiFetch<TaskDetailRead>(
          `/api/v1/organizations/${orgId}/tasks/${taskId}`
        ),
        apiFetch<TaskListResponse>(
          `/api/v1/organizations/${orgId}/tasks?limit=100`
        ).catch(() => null),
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
        task,
        candidates: (listRes?.items ?? []).filter((t) => t.id !== taskId),
        members: Array.isArray(membersRes)
          ? membersRes
          : (membersRes?.items ?? []),
        projects: projectsRes?.items ?? [],
      };
    },
    { org: null, task: null, candidates: [], members: [], projects: [] },
    Boolean(orgId && taskId),
    [orgId, taskId, canReadMembers, canReadProjects]
  );

  const orgTz = data.org?.timezone ?? "UTC";
  const task = data.task;

  const { data: editProjectDetail } =
    useAsyncResource<ProjectDetailRead | null>(
      async () =>
        apiFetch<ProjectDetailRead>(
          `/api/v1/organizations/${orgId}/projects/${projectDraft}`
        ).catch(() => null),
      null,
      Boolean(editOpen && orgId && projectDraft && canReadProjects),
      [editOpen, orgId, projectDraft, canReadProjects]
    );

  const startEditing = () => {
    if (!task) return;
    setTitleDraft(task.title);
    setDescDraft(task.description);
    setPrioDraft(task.priority);
    setAssigneeDraft(task.assignee_user_id ?? "");
    setProjectDraft(task.project_id ?? "");
    setMilestoneDraft(task.milestone_id ?? "");
    setStartDraft(task.start_date ?? "");
    setDueDraft(isoToOrgDateKey(task.due_at, orgTz) ?? "");
    setHoursDraft(task.estimated_hours ?? "");
    setMutationError(null);
    setEditOpen(true);
  };

  const patchTask = async (
    payload: Record<string, unknown>,
    message: string
  ): Promise<boolean> => {
    if (!task) return false;
    setSaving(true);
    setMutationError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      toast.success("Task updated", message);
      emitWorkspaceMutated();
      reload();
      return true;
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : "Could not update task.";
      setMutationError(msg);
      toast.error("Update blocked", msg);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDetails = async (e: FormEvent) => {
    e.preventDefault();
    if (!task) return;
    const ok = await patchTask(
      {
        title: titleDraft.trim(),
        description: descDraft.trim(),
        priority: prioDraft,
        assignee_user_id: assigneeDraft || null,
        unassign: !assigneeDraft && Boolean(task.assignee_user_id),
        project_id: projectDraft || null,
        clear_project: !projectDraft && Boolean(task.project_id),
        milestone_id: milestoneDraft || null,
        clear_milestone: !milestoneDraft && Boolean(task.milestone_id),
        start_date: startDraft || null,
        clear_start_date: !startDraft && Boolean(task.start_date),
        due_at: dueDraft ? orgDateInputToDueIso(dueDraft, orgTz) : null,
        clear_due_at: !dueDraft && Boolean(task.due_at),
        estimated_hours: hoursDraft.trim() || null,
        clear_estimated_hours:
          !hoursDraft.trim() && task.estimated_hours !== null,
      },
      "Changes saved"
    );
    if (ok) setEditOpen(false);
  };

  const handleAddSubtask = async (e: FormEvent) => {
    e.preventDefault();
    if (!task || !subtaskTitle.trim()) return;
    setSaving(true);
    setMutationError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/tasks`, {
        method: "POST",
        body: JSON.stringify({
          title: subtaskTitle.trim(),
          parent_task_id: task.id,
          project_id: task.project_id ?? null,
          assignee_user_id: subtaskAssignee || null,
          priority: task.priority,
        }),
      });
      setSubtaskTitle("");
      setSubtaskAssignee("");
      toast.success("Subtask created");
      emitWorkspaceMutated();
      reload();
    } catch (err) {
      toast.error(
        "Could not create subtask",
        err instanceof ApiClientError ? err.message : "Error adding subtask."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSubtask = async (sub: TaskRead) => {
    setSaving(true);
    try {
      const next = sub.status === "completed" ? "todo" : "completed";
      await apiFetch(`/api/v1/organizations/${orgId}/tasks/${sub.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      emitWorkspaceMutated();
      reload();
    } catch (err) {
      toast.error(
        "Subtask update failed",
        err instanceof ApiClientError ? err.message : "Update failed."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAddDependency = async (e: FormEvent) => {
    e.preventDefault();
    if (!task || !blockerTaskId) return;
    setSaving(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/tasks/${task.id}/dependencies`,
        {
          method: "POST",
          body: JSON.stringify({ depends_on_task_id: blockerTaskId }),
        }
      );
      setBlockerTaskId("");
      toast.success("Blocking dependency linked");
      reload();
    } catch (err) {
      toast.error(
        "Dependency rejected",
        err instanceof ApiClientError ? err.message : "Invalid dependency."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveDependency = async (depId: string) => {
    if (!task) return;
    setSaving(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/tasks/${task.id}/dependencies/${depId}`,
        { method: "DELETE" }
      );
      toast.success("Dependency removed");
      reload();
    } catch (err) {
      toast.error(
        "Remove failed",
        err instanceof ApiClientError ? err.message : "Could not remove dependency."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!task || !commentBody.trim()) return;
    setSaving(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/tasks/${task.id}/comments`,
        {
          method: "POST",
          body: JSON.stringify({ body: commentBody.trim() }),
        }
      );
      setCommentBody("");
      reload();
    } catch (err) {
      toast.error(
        "Comment failed",
        err instanceof ApiClientError ? err.message : "Could not add comment."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCommentEdit = async (commentId: string) => {
    if (!task || !editingCommentBody.trim()) return;
    setSaving(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/tasks/${task.id}/comments/${commentId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ body: editingCommentBody.trim() }),
        }
      );
      setEditingCommentId(null);
      setEditingCommentBody("");
      toast.success("Comment updated");
      reload();
    } catch (err) {
      toast.error(
        "Edit failed",
        err instanceof ApiClientError ? err.message : "Could not edit comment."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!task) return;
    setSaving(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/tasks/${task.id}/comments/${commentId}`,
        { method: "DELETE" }
      );
      toast.success("Comment deleted");
      reload();
    } catch (err) {
      toast.error(
        "Delete failed",
        err instanceof ApiClientError ? err.message : "Could not delete comment."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTask = async () => {
    if (!task) return;
    setSaving(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/tasks/${task.id}`, {
        method: "DELETE",
      });
      toast.success("Task deleted", task.title);
      emitWorkspaceMutated();
      router.push(task.project_id ? `/app/projects/${task.project_id}` : "/app/tasks");
    } catch (err) {
      toast.error(
        "Delete failed",
        err instanceof ApiClientError ? err.message : "Could not delete task."
      );
    } finally {
      setSaving(false);
      setDeleteOpen(false);
    }
  };

  if (loading && !task) {
    return (
      <AppShell title="Task Details">
        <LoadingState label="Loading task workspace..." />
      </AppShell>
    );
  }

  if (error || !task) {
    return (
      <AppShell title="Task Details">
        <ErrorState
          title="Task unavailable"
          message={
            error ?? "This task could not be found or access is restricted."
          }
          onRetry={reload}
        />
      </AppShell>
    );
  }

  const allowedNext = VALID_TASK_TRANSITIONS[task.status] ?? [];
  const canDeleteCommentAny = hasPermission("tasks.delete");

  return (
    <AppShell
      title={task.title}
      subtitle={`Creator: ${task.creator_name ?? "Team member"} · Assignee: ${
        task.assignee_name ?? "Unassigned"
      }${task.project_code ? ` · Project: ${task.project_code}` : ""}`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            <>
              {!editOpen ? (
                <Button size="sm" variant="secondary" onClick={startEditing}>
                  Edit details
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setEditOpen(false)}
                >
                  Cancel edit
                </Button>
              )}
              {task.status !== "completed" &&
                task.status !== "cancelled" &&
                task.status !== "blocked" && (
                <Button
                  size="sm"
                  disabled={saving}
                  onClick={() =>
                    void patchTask({ status: "completed" }, "Marked completed")
                  }
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark complete
                </Button>
              )}
              <Select
                aria-label="Task status transition"
                value={task.status}
                disabled={saving}
                onChange={(e) => {
                  if (e.target.value !== task.status) {
                    void patchTask(
                      { status: e.target.value },
                      `Status -> ${formatEnumLabel(e.target.value)}`
                    );
                  }
                }}
                className="h-8 !w-auto min-w-[140px] text-xs"
              >
                <option value={task.status}>
                  Status: {formatEnumLabel(task.status)}
                </option>
                {allowedNext.map((ns) => (
                  <option key={ns} value={ns}>
                    Move to {formatEnumLabel(ns)}
                  </option>
                ))}
              </Select>
            </>
          )}
          {canDelete && (
            <Button
              size="sm"
              variant="danger"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        <Breadcrumbs
          items={[
            { label: "Tasks", href: "/app/tasks" },
            ...(task.project_id && task.project_name
              ? [
                  {
                    label: `${task.project_code} — ${task.project_name}`,
                    href: `/app/projects/${task.project_id}`,
                  },
                ]
              : []),
            { label: task.title },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge tone={task.is_overdue ? "danger" : getStatusBadgeTone(task.status)}>
            {task.is_overdue ? "overdue" : formatEnumLabel(task.status)}
          </Badge>
          <Badge tone={getStatusBadgeTone(task.priority)}>
            {task.priority} priority
          </Badge>
          {task.is_blocked_by_dependencies && (
            <Badge tone="danger">Blocked by upstream dependency</Badge>
          )}
          {task.project_id && canReadProjects && (
            <Link
              href={`/app/projects/${task.project_id}`}
              className="inline-flex items-center gap-1 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-2.5 py-1 font-semibold text-[var(--nbos-accent)] hover:border-[var(--nbos-accent)]"
            >
              <span>
                Project: {task.project_code} — {task.project_name}
              </span>
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          )}
          {task.parent_task_id && (
            <Link
              href={`/app/tasks/${task.parent_task_id}`}
              className="inline-flex items-center gap-1 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-2.5 py-1 font-semibold text-[var(--nbos-ink-primary)] hover:border-[var(--nbos-accent)]"
            >
              <GitBranch className="h-3 w-3" aria-hidden="true" />
              <span>Parent Task: {task.parent_task_title ?? "View Parent"}</span>
            </Link>
          )}
        </div>

        <ValidationMessage message={mutationError ?? undefined} />

        {editOpen ? (
          <PagePanel title="Edit Task Details">
            <form onSubmit={(e) => void handleSaveDetails(e)} className="space-y-4">
              <FormField label="Task Title" htmlFor="et-title" required>
                <Input
                  id="et-title"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  required
                  minLength={2}
                />
              </FormField>
              <FormField label="Description" htmlFor="et-desc">
                <Textarea
                  id="et-desc"
                  rows={3}
                  value={descDraft}
                  onChange={(e) => setDescDraft(e.target.value)}
                />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-3">
                <FormField label="Priority" htmlFor="et-prio">
                  <Select
                    id="et-prio"
                    value={prioDraft}
                    onChange={(e) => setPrioDraft(e.target.value)}
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </Select>
                </FormField>
                {data.members.length > 0 && (
                  <FormField label="Assignee" htmlFor="et-assignee">
                    <Select
                      id="et-assignee"
                      value={assigneeDraft}
                      onChange={(e) => setAssigneeDraft(e.target.value)}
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
                <FormField label="Estimated Hours" htmlFor="et-hours">
                  <Input
                    id="et-hours"
                    type="number"
                    min="0"
                    step="0.25"
                    value={hoursDraft}
                    onChange={(e) => setHoursDraft(e.target.value)}
                  />
                </FormField>
                <FormField label="Start Date" htmlFor="et-start">
                  <Input
                    id="et-start"
                    type="date"
                    value={startDraft}
                    onChange={(e) => setStartDraft(e.target.value)}
                  />
                </FormField>
                <FormField label="Due Date" htmlFor="et-due">
                  <Input
                    id="et-due"
                    type="date"
                    value={dueDraft}
                    onChange={(e) => setDueDraft(e.target.value)}
                  />
                </FormField>
                {data.projects.length > 0 && !task.parent_task_id && (
                  <FormField label="Project" htmlFor="et-proj">
                    <Select
                      id="et-proj"
                      value={projectDraft}
                      onChange={(e) => {
                        setProjectDraft(e.target.value);
                        setMilestoneDraft("");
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
                {projectDraft &&
                  (editProjectDetail?.milestones.length ?? 0) > 0 && (
                    <FormField label="Milestone" htmlFor="et-ms">
                      <Select
                        id="et-ms"
                        value={milestoneDraft}
                        onChange={(e) => setMilestoneDraft(e.target.value)}
                      >
                        <option value="">No milestone</option>
                        {editProjectDetail?.milestones.map((ms) => (
                          <option key={ms.id} value={ms.id}>
                            {ms.title}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                  )}
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setEditOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" loading={saving}>
                  Save task
                </Button>
              </div>
            </form>
          </PagePanel>
        ) : (
          <PagePanel title="Operational Specification">
            <div className="space-y-4">
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--nbos-ink-secondary)]">
                {task.description || "No description provided."}
              </p>
              <dl className="grid gap-4 border-t border-[var(--nbos-border-subtle)] pt-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <dt className="text-[var(--nbos-ink-muted)]">Start Date</dt>
                  <dd className="nbos-mono mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                    {task.start_date
                      ? formatOrgDisplayDate(task.start_date, prefs.dateFormat, orgTz)
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--nbos-ink-muted)]">Due Date ({orgTz})</dt>
                  <dd
                    className={`nbos-mono mt-0.5 font-medium ${
                      task.is_overdue
                        ? "text-[var(--nbos-danger)]"
                        : "text-[var(--nbos-ink-primary)]"
                    }`}
                  >
                    {task.due_at
                      ? formatOrgDisplayDate(task.due_at, prefs.dateFormat, orgTz)
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--nbos-ink-muted)]">Estimated Effort</dt>
                  <dd className="nbos-mono mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                    {task.estimated_hours ? `${task.estimated_hours} hrs` : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--nbos-ink-muted)]">Milestone</dt>
                  <dd className="mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                    {task.milestone_title || "None"}
                  </dd>
                </div>
              </dl>
            </div>
          </PagePanel>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Subtasks Panel (only for top-level tasks; parent tasks stay 1-level deep) */}
          {!task.parent_task_id && (
            <PagePanel
              title={`Subtasks (${task.completed_subtask_count ?? 0}/${task.subtask_count ?? 0})`}
              subtitle="One-level execution breakdown tracked toward parent task readiness."
            >
              {(task.subtasks?.length ?? 0) === 0 ? (
                <p className="mb-3 text-xs text-[var(--nbos-ink-muted)]">
                  No subtasks added yet.
                </p>
              ) : (
                <ul className="mb-4 divide-y divide-[var(--nbos-border-subtle)] text-xs">
                  {task.subtasks?.map((sub) => (
                    <li
                      key={sub.id}
                      className="flex items-center justify-between gap-2 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {canWrite && (
                          <input
                            type="checkbox"
                            aria-label={`Toggle subtask ${sub.title}`}
                            checked={sub.status === "completed"}
                            onChange={() => void handleToggleSubtask(sub)}
                            className="h-4 w-4 accent-[var(--nbos-accent)] cursor-pointer"
                          />
                        )}
                        <Link
                          href={`/app/tasks/${sub.id}`}
                          className={`truncate font-medium hover:text-[var(--nbos-accent)] hover:underline ${
                            sub.status === "completed"
                              ? "text-[var(--nbos-ink-muted)] line-through"
                              : "text-[var(--nbos-ink-primary)]"
                          }`}
                        >
                          {sub.title}
                        </Link>
                      </div>
                      <Badge tone={getStatusBadgeTone(sub.status)}>
                        {formatEnumLabel(sub.status)}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
              {canWrite && (
                <form
                  onSubmit={(e) => void handleAddSubtask(e)}
                  className="flex flex-wrap items-center gap-2"
                >
                  <Input
                    aria-label="New subtask title"
                    value={subtaskTitle}
                    onChange={(e) => setSubtaskTitle(e.target.value)}
                    placeholder="Add subtask title..."
                    required
                    minLength={2}
                    className="min-w-[180px] flex-1"
                  />
                  {data.members.length > 0 && (
                    <Select
                      aria-label="Subtask assignee"
                      value={subtaskAssignee}
                      onChange={(e) => setSubtaskAssignee(e.target.value)}
                      className="h-9 !w-auto min-w-[130px]"
                    >
                      <option value="">Unassigned</option>
                      {data.members.map((m) => (
                        <option key={m.user_id} value={m.user_id}>
                          {m.full_name}
                        </option>
                      ))}
                    </Select>
                  )}
                  <Button size="sm" type="submit" loading={saving}>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add subtask
                  </Button>
                </form>
              )}
            </PagePanel>
          )}

          {/* Dependencies Panel */}
          <PagePanel
            title="Blocking Dependencies"
            subtitle="Tasks cannot be completed until upstream blockers are resolved."
          >
            <div className="space-y-4 text-xs">
              <div>
                <p className="mb-1.5 font-semibold text-[var(--nbos-ink-secondary)]">
                  Blocked By ({task.blocked_by.length})
                </p>
                {task.blocked_by.length === 0 ? (
                  <p className="text-[var(--nbos-ink-muted)]">
                    No upstream blockers.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {task.blocked_by.map((dep) => (
                      <li
                        key={dep.dependency_id}
                        className="flex items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-2.5 py-2"
                      >
                        <Link
                          href={`/app/tasks/${dep.depends_on_task_id}`}
                          className="flex min-w-0 items-center gap-1.5 font-medium text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                        >
                          <Link2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{dep.title}</span>
                        </Link>
                        <div className="flex shrink-0 items-center gap-2">
                          <Badge tone={getStatusBadgeTone(dep.status)}>
                            {formatEnumLabel(dep.status)}
                          </Badge>
                          {canWrite && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                void handleRemoveDependency(dep.dependency_id)
                              }
                            >
                              Remove
                            </Button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {(task.blocks?.length ?? 0) > 0 && (
                <div>
                  <p className="mb-1.5 font-semibold text-[var(--nbos-ink-secondary)]">
                    Blocking Downstream ({task.blocks?.length ?? 0})
                  </p>
                  <ul className="space-y-1.5">
                    {task.blocks?.map((blk) => (
                      <li
                        key={blk.dependency_id}
                        className="flex items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-2.5 py-2"
                      >
                        <Link
                          href={`/app/tasks/${blk.task_id}`}
                          className="truncate font-medium text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                        >
                          {blk.title}
                        </Link>
                        <Badge tone={getStatusBadgeTone(blk.status)}>
                          {formatEnumLabel(blk.status)}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {canWrite && (
                <form
                  onSubmit={(e) => void handleAddDependency(e)}
                  className="flex flex-wrap items-center gap-2 pt-1"
                >
                  <Select
                    aria-label="Select blocking task"
                    value={blockerTaskId}
                    onChange={(e) => setBlockerTaskId(e.target.value)}
                    className="h-9 min-w-[200px] flex-1"
                  >
                    <option value="">Select upstream blocker...</option>
                    {data.candidates.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({formatEnumLabel(c.status)})
                      </option>
                    ))}
                  </Select>
                  <Button
                    size="sm"
                    variant="secondary"
                    type="submit"
                    loading={saving}
                    disabled={!blockerTaskId}
                  >
                    Add blocker
                  </Button>
                </form>
              )}
            </div>
          </PagePanel>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <PagePanel title={`Comments (${task.comments.length})`}>
            <ul className="mb-4 space-y-2.5 text-xs">
              {task.comments.length === 0 ? (
                <li className="text-[var(--nbos-ink-muted)]">
                  No comments yet.
                </li>
              ) : (
                task.comments.map((c) => {
                  const isMine = user?.id && c.author_user_id === user.id;
                  const isEditing = editingCommentId === c.id;
                  return (
                    <li
                      key={c.id}
                      className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--nbos-ink-muted)]">
                        <span className="font-semibold text-[var(--nbos-ink-secondary)]">
                          {c.author_name} {c.is_edited ? "(edited)" : ""}
                        </span>
                        <span>{formatDisplayDateTime(c.created_at)}</span>
                      </div>
                      {isEditing ? (
                        <div className="mt-2 space-y-2">
                          <Textarea
                            rows={2}
                            value={editingCommentBody}
                            onChange={(e) =>
                              setEditingCommentBody(e.target.value)
                            }
                          />
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              loading={saving}
                              onClick={() => void handleSaveCommentEdit(c.id)}
                            >
                              Save
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setEditingCommentId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="mt-1 whitespace-pre-wrap text-[var(--nbos-ink-primary)]">
                            {c.body}
                          </p>
                          {(isMine || canDeleteCommentAny) && (
                            <div className="mt-2 flex gap-2">
                              {isMine && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCommentId(c.id);
                                    setEditingCommentBody(c.body);
                                  }}
                                  className="text-[11px] font-medium text-[var(--nbos-accent)] hover:underline cursor-pointer"
                                >
                                  Edit
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleDeleteComment(c.id)}
                                className="text-[11px] font-medium text-[var(--nbos-danger)] hover:underline cursor-pointer"
                              >
                                Delete
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </li>
                  );
                })
              )}
            </ul>
            {canWrite && (
              <form
                onSubmit={(e) => void handleAddComment(e)}
                className="space-y-2"
              >
                <Textarea
                  rows={2}
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Post a status note or update..."
                />
                <Button size="sm" type="submit" loading={saving}>
                  Post comment
                </Button>
              </form>
            )}
          </PagePanel>

          <PagePanel title="Activity History">
            {task.activities.length === 0 ? (
              <p className="text-xs text-[var(--nbos-ink-muted)]">
                No activity recorded yet.
              </p>
            ) : (
              <ul className="space-y-2 text-xs">
                {task.activities.map((a) => (
                  <li
                    key={a.id}
                    className="border-b border-[var(--nbos-border-subtle)] pb-2 last:border-b-0"
                  >
                    <p className="font-medium text-[var(--nbos-ink-primary)]">
                      {a.summary}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--nbos-ink-muted)]">
                      {a.actor_name} · {formatDisplayDateTime(a.created_at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </PagePanel>
        </div>
      </div>

      <ConfirmationDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDeleteTask}
        loading={saving}
        tone="danger"
        title="Delete Task"
        description={`Delete task "${task.title}" permanently?`}
        confirmLabel="Delete task"
      />
    </AppShell>
  );
}
