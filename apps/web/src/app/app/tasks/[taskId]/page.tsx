"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeft, Trash2 } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Select, Textarea } from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  MemberRead,
  TaskDetailRead,
  TaskListResponse,
  TaskRead,
} from "@/lib/types";

interface DetailBundle {
  task: TaskDetailRead | null;
  members: MemberRead[];
  otherTasks: TaskRead[];
}

export default function TaskDetailPage() {
  const params = useParams<{ taskId: string }>();
  const router = useRouter();
  const taskId = params.taskId;
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;

  const { data, loading, error, reload } = useAsyncResource<DetailBundle>(
    async () => {
      const [task, listRes] = await Promise.all([
        apiFetch<TaskDetailRead>(
          `/api/v1/organizations/${orgId}/tasks/${taskId}`
        ),
        apiFetch<TaskListResponse>(
          `/api/v1/organizations/${orgId}/tasks?limit=100`
        ),
      ]);
      const members = hasPermission("members.read")
        ? await apiFetch<MemberRead[]>(
            `/api/v1/organizations/${orgId}/members`
          )
        : [];
      return {
        task,
        members,
        otherTasks: listRes.items.filter((t) => t.id !== taskId),
      };
    },
    { task: null, members: [], otherTasks: [] },
    Boolean(orgId && taskId),
    [orgId, taskId]
  );

  const [commentBody, setCommentBody] = useState("");
  const [blockerTaskId, setBlockerTaskId] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const canWrite = hasPermission("tasks.write");
  const canDelete = hasPermission("tasks.delete");

  const patchTask = async (body: Record<string, unknown>) => {
    if (!orgId) return;
    setSaving(true);
    setMutationError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/tasks/${taskId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to update task."
      );
    } finally {
      setSaving(false);
    }
  };

  const onSaveEdits = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const assignee = String(form.get("assignee") || "");
    const dueVal = String(form.get("due_date") || "");
    await patchTask({
      title: String(form.get("title") || ""),
      description: String(form.get("description") || ""),
      status: String(form.get("status") || "todo"),
      priority: String(form.get("priority") || "medium"),
      assignee_user_id: assignee || null,
      unassign: !assignee,
      due_at: dueVal ? new Date(`${dueVal}T17:00:00Z`).toISOString() : null,
      clear_due_at: !dueVal,
    });
  };

  const onPostComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || !commentBody.trim()) return;
    setSaving(true);
    setMutationError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/tasks/${taskId}/comments`, {
        method: "POST",
        body: JSON.stringify({ body: commentBody }),
      });
      setCommentBody("");
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to post comment."
      );
    } finally {
      setSaving(false);
    }
  };

  const onAddDependency = async () => {
    if (!orgId || !blockerTaskId) return;
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/tasks/${taskId}/dependencies`,
        {
          method: "POST",
          body: JSON.stringify({ depends_on_task_id: blockerTaskId }),
        }
      );
      setBlockerTaskId("");
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Failed to add blocking dependency."
      );
    }
  };

  const onRemoveDependency = async (depId: string) => {
    if (!orgId) return;
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/tasks/${taskId}/dependencies/${depId}`,
        { method: "DELETE" }
      );
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Failed to remove dependency."
      );
    }
  };

  const onDeleteTask = async () => {
    if (!orgId) return;
    setSaving(true);
    setMutationError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/tasks/${taskId}`, {
        method: "DELETE",
      });
      router.push("/app/tasks");
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to delete task."
      );
      setDeleteOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const task = data.task;
  const activeError = mutationError ?? error;

  return (
    <AppShell
      title={task ? task.title : "Task Detail"}
      subtitle={
        task
          ? `Module origin: ${task.source_module}${
              task.source_entity_type ? ` (${task.source_entity_type})` : ""
            }`
          : "Loading task specification..."
      }
      actions={
        <div className="flex items-center gap-2">
          <Link
            href="/app/tasks"
            className="inline-flex h-8 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-3 text-xs font-semibold text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-surface-2)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All tasks
          </Link>
          {canDelete && task && (
            <Button
              variant="danger"
              size="sm"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
          )}
        </div>
      }
    >
      {loading ? (
        <LoadingState />
      ) : !task ? (
        <ErrorState
          message={activeError || "Task not found."}
          onRetry={reload}
        />
      ) : (
        <div className="space-y-6">
          {activeError && (
            <ErrorState title="Task error" message={activeError} />
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              <PagePanel title="Task Specification">
                <form
                  key={task.updated_at}
                  onSubmit={(e) => void onSaveEdits(e)}
                  className="space-y-4"
                >
                  <FormField label="Task Title" htmlFor="edit-title" required>
                    <Input
                      id="edit-title"
                      name="title"
                      defaultValue={task.title}
                      disabled={!canWrite}
                      required
                    />
                  </FormField>

                  <FormField label="Description" htmlFor="edit-desc">
                    <Textarea
                      id="edit-desc"
                      name="description"
                      defaultValue={task.description}
                      disabled={!canWrite}
                    />
                  </FormField>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField label="Status" htmlFor="edit-status">
                      <Select
                        id="edit-status"
                        name="status"
                        defaultValue={task.status}
                        disabled={!canWrite}
                      >
                        <option value="todo">To Do</option>
                        <option value="in_progress">In Progress</option>
                        <option value="in_review">In Review</option>
                        <option value="completed">Completed</option>
                        <option value="cancelled">Cancelled</option>
                      </Select>
                    </FormField>

                    <FormField label="Priority" htmlFor="edit-priority">
                      <Select
                        id="edit-priority"
                        name="priority"
                        defaultValue={task.priority}
                        disabled={!canWrite}
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                        <option value="urgent">Urgent</option>
                      </Select>
                    </FormField>

                    <FormField label="Assignee" htmlFor="edit-assignee">
                      <Select
                        id="edit-assignee"
                        name="assignee"
                        defaultValue={task.assignee_user_id || ""}
                        disabled={!canWrite}
                      >
                        <option value="">Unassigned</option>
                        {data.members.map((m) => (
                          <option key={m.user_id} value={m.user_id}>
                            {m.full_name}
                          </option>
                        ))}
                      </Select>
                    </FormField>

                    <FormField label="Due Date" htmlFor="edit-due">
                      <Input
                        id="edit-due"
                        name="due_date"
                        type="date"
                        defaultValue={
                          task.due_at ? task.due_at.slice(0, 10) : ""
                        }
                        disabled={!canWrite}
                      />
                    </FormField>
                  </div>

                  {canWrite && (
                    <div className="flex justify-end border-t border-[var(--nbos-border-subtle)] pt-3">
                      <Button type="submit" size="sm" loading={saving}>
                        Save changes
                      </Button>
                    </div>
                  )}
                </form>
              </PagePanel>

              <PagePanel title={`Comments (${task.comments.length})`}>
                <div className="space-y-4">
                  {task.comments.length === 0 ? (
                    <p className="text-xs text-[var(--nbos-ink-muted)]">
                      No comments yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--nbos-border-subtle)]">
                      {task.comments.map((c) => (
                        <div key={c.id} className="space-y-1 py-3 first:pt-0">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold">{c.author_name}</span>
                            <span className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                              {new Date(c.created_at).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-sm text-[var(--nbos-ink-secondary)]">
                            {c.body}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {canWrite && (
                    <form
                      onSubmit={(e) => void onPostComment(e)}
                      className="space-y-2 border-t border-[var(--nbos-border-subtle)] pt-3"
                    >
                      <Textarea
                        placeholder="Write an update or handover note..."
                        value={commentBody}
                        onChange={(e) => setCommentBody(e.target.value)}
                        required
                      />
                      <div className="flex justify-end">
                        <Button type="submit" size="sm" loading={saving}>
                          Post comment
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              </PagePanel>
            </div>

            <div className="space-y-6 lg:col-span-5">
              <PagePanel title="Blocking Dependencies">
                <div className="space-y-3">
                  {task.blocked_by.length === 0 ? (
                    <p className="text-xs text-[var(--nbos-ink-muted)]">
                      No blocking prerequisite tasks.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--nbos-border-subtle)]">
                      {task.blocked_by.map((dep) => (
                        <div
                          key={dep.dependency_id}
                          className="flex items-center justify-between gap-2 py-2.5 text-xs"
                        >
                          <div className="space-y-0.5">
                            <Link
                              href={`/app/tasks/${dep.depends_on_task_id}`}
                              className="font-semibold hover:underline"
                            >
                              {dep.title}
                            </Link>
                            <div>
                              <Badge
                                tone={
                                  dep.status === "completed"
                                    ? "success"
                                    : "warning"
                                }
                              >
                                {dep.status}
                              </Badge>
                            </div>
                          </div>
                          {canWrite && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                void onRemoveDependency(dep.dependency_id)
                              }
                            >
                              Remove
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {canWrite && data.otherTasks.length > 0 && (
                    <div className="flex gap-2 border-t border-[var(--nbos-border-subtle)] pt-3">
                      <Select
                        aria-label="Select blocking task"
                        value={blockerTaskId}
                        onChange={(e) => setBlockerTaskId(e.target.value)}
                        className="h-8 text-xs"
                      >
                        <option value="">Select blocking task...</option>
                        {data.otherTasks.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.title} ({t.status})
                          </option>
                        ))}
                      </Select>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void onAddDependency()}
                      >
                        Link
                      </Button>
                    </div>
                  )}
                </div>
              </PagePanel>

              <PagePanel title="Activity Timeline">
                <div className="divide-y divide-[var(--nbos-border-subtle)]">
                  {task.activities.map((act) => (
                    <div key={act.id} className="space-y-0.5 py-2.5 text-xs">
                      <p className="font-semibold text-[var(--nbos-ink-primary)]">
                        {act.summary}
                      </p>
                      <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                        {act.actor_name} ·{" "}
                        <span className="nbos-mono">
                          {new Date(act.created_at).toLocaleString()}
                        </span>
                      </p>
                    </div>
                  ))}
                </div>
              </PagePanel>
            </div>
          </div>
        </div>
      )}

      <Dialog
        open={deleteOpen}
        title="Delete task?"
        description="Deleting permanently removes this task, its comments, and activity history."
        onClose={() => setDeleteOpen(false)}
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={saving}
            onClick={() => void onDeleteTask()}
          >
            Confirm delete
          </Button>
        </div>
      </Dialog>
    </AppShell>
  );
}
