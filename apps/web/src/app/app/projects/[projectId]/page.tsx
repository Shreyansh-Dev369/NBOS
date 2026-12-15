"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeft, CheckCircle2, Plus, UserPlus } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Select, Textarea } from "@/components/ui/form-field";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type { MemberRead, ProjectDetailRead } from "@/lib/types";

interface ProjectDetailBundle {
  project: ProjectDetailRead | null;
  orgMembers: MemberRead[];
}

const INITIAL_BUNDLE: ProjectDetailBundle = {
  project: null,
  orgMembers: [],
};

export default function ProjectDetailPage() {
  const params = useParams<{ projectId: string }>();
  const projectId = params.projectId;
  const { user, activeMembership, hasPermission, isModuleEnabled } = useAuth();
  const orgId = activeMembership?.organization_id;

  const canManage = hasPermission("projects.manage");
  const canReadOrgMembers = hasPermission("members.read");
  const hasTasksModule =
    isModuleEnabled("tasks") && hasPermission("tasks.write");

  const { data, loading, error, reload } =
    useAsyncResource<ProjectDetailBundle>(
      async () => {
        const [project, orgMembers] = await Promise.all([
          apiFetch<ProjectDetailRead>(
            `/api/v1/organizations/${orgId}/projects/${projectId}`
          ),
          canReadOrgMembers
            ? apiFetch<MemberRead[]>(`/api/v1/organizations/${orgId}/members`)
            : Promise.resolve<MemberRead[]>([]),
        ]);
        return { project, orgMembers };
      },
      INITIAL_BUNDLE,
      Boolean(orgId && projectId),
      [orgId, projectId, canReadOrgMembers]
    );

  const [milestoneModal, setMilestoneModal] = useState(false);
  const [taskModal, setTaskModal] = useState(false);
  const [memberModal, setMemberModal] = useState(false);

  const [msTitle, setMsTitle] = useState("");
  const [msDesc, setMsDesc] = useState("");
  const [msDue, setMsDue] = useState("");

  const [taskTitle, setTaskTitle] = useState("");
  const [taskDesc, setTaskDesc] = useState("");
  const [taskPriority, setTaskPriority] = useState("medium");
  const [taskDue, setTaskDue] = useState("");
  const [taskAssignee, setTaskAssignee] = useState("");
  const [taskMilestone, setTaskMilestone] = useState("");

  const [newMemberUserId, setNewMemberUserId] = useState("");
  const [newMemberRole, setNewMemberRole] = useState("contributor");

  const [commentBody, setCommentBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const project = data.project;
  const myProjectMembership = project?.members.find(
    (m) => m.user_id === user?.id
  );
  const isViewerOnly =
    Boolean(project) &&
    !canManage &&
    project?.owner_user_id !== user?.id &&
    myProjectMembership?.project_role === "viewer";
  const canWriteProject = hasPermission("projects.write") && !isViewerOnly;

  const updateStatus = async (nextStatus: string) => {
    if (!orgId || !project) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/projects/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      await reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to update project status."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCreateMilestone = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || !project) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/projects/${project.id}/milestones`,
        {
          method: "POST",
          body: JSON.stringify({
            title: msTitle.trim(),
            description: msDesc.trim(),
            due_date: msDue || null,
          }),
        }
      );
      setMsTitle("");
      setMsDesc("");
      setMsDue("");
      setMilestoneModal(false);
      await reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to create milestone."
      );
    } finally {
      setBusy(false);
    }
  };

  const toggleMilestone = async (milestoneId: string, currentStatus: string) => {
    if (!orgId || !project) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/projects/${project.id}/milestones/${milestoneId}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            status: currentStatus === "completed" ? "open" : "completed",
          }),
        }
      );
      await reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to update milestone."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || !project) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/projects/${project.id}/tasks`,
        {
          method: "POST",
          body: JSON.stringify({
            title: taskTitle.trim(),
            description: taskDesc.trim(),
            priority: taskPriority,
            due_at: taskDue ? new Date(taskDue).toISOString() : null,
            assignee_user_id: taskAssignee || null,
            milestone_id: taskMilestone || null,
          }),
        }
      );
      setTaskTitle("");
      setTaskDesc("");
      setTaskPriority("medium");
      setTaskDue("");
      setTaskAssignee("");
      setTaskMilestone("");
      setTaskModal(false);
      await reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to create project task."
      );
    } finally {
      setBusy(false);
    }
  };

  const toggleTaskStatus = async (taskId: string, currentStatus: string) => {
    if (!orgId) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/tasks/${taskId}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: currentStatus === "completed" ? "todo" : "completed",
        }),
      });
      await reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to update shared task."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || !project || !newMemberUserId) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/projects/${project.id}/members`,
        {
          method: "POST",
          body: JSON.stringify({
            user_id: newMemberUserId,
            project_role: newMemberRole,
          }),
        }
      );
      setNewMemberUserId("");
      setNewMemberRole("contributor");
      setMemberModal(false);
      await reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to assign project member."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || !project || !commentBody.trim()) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/projects/${project.id}/comments`,
        {
          method: "POST",
          body: JSON.stringify({ body: commentBody.trim() }),
        }
      );
      setCommentBody("");
      await reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to post comment."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell
      title={project ? `${project.code} — ${project.name}` : "Project Workspace"}
      subtitle={
        project
          ? `${project.owner_name ? `Owner: ${project.owner_name}` : "No owner"}${
              project.customer_name ? ` · Customer: ${project.customer_name}` : ""
            }`
          : "Loading project record"
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/app/projects"
            className="inline-flex h-9 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-3 text-xs font-medium text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-surface-2)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All projects
          </Link>
          {canWriteProject && hasTasksModule && (
            <Button size="sm" onClick={() => setTaskModal(true)}>
              <Plus className="h-3.5 w-3.5" />
              Add task
            </Button>
          )}
        </div>
      }
    >
      {loading && !project ? (
        <LoadingState label="Loading project workspace..." />
      ) : error ? (
        <ErrorState title="Could not open project" message={error} onRetry={reload} />
      ) : project ? (
        <div className="space-y-6">
          {mutationError && (
            <div
              role="alert"
              className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-danger)]/30 bg-[var(--nbos-danger-tint)] px-4 py-3 text-xs text-[var(--nbos-danger)]"
            >
              {mutationError}
            </div>
          )}

          {/* Derived progress & schedule summary */}
          <section className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-5">
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
              <div className="max-w-2xl space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    tone={
                      project.status === "completed"
                        ? "success"
                        : project.status === "on_hold"
                        ? "warning"
                        : "accent"
                    }
                  >
                    {project.status.replace("_", " ")}
                  </Badge>
                  {isViewerOnly && (
                    <Badge tone="neutral">Viewer (read-only membership)</Badge>
                  )}
                  <span className="font-mono text-xs text-[var(--nbos-ink-muted)]">
                    {project.start_date ?? "No start"} →{" "}
                    {project.target_end_date ?? "No target date"}
                  </span>
                </div>
                {project.description ? (
                  <p className="text-sm text-[var(--nbos-ink-secondary)]">
                    {project.description}
                  </p>
                ) : (
                  <p className="text-xs text-[var(--nbos-ink-muted)]">
                    No project brief recorded.
                  </p>
                )}
              </div>

              {canWriteProject && (
                <div className="w-full md:w-48">
                  <FormField label="Project Status">
                    <Select
                      aria-label="Project status"
                      disabled={busy}
                      value={project.status}
                      onChange={(e) => updateStatus(e.target.value)}
                    >
                      <option value="planned">Planned</option>
                      <option value="active">Active</option>
                      <option value="on_hold">On Hold</option>
                      <option value="completed">Completed</option>
                      <option value="archived">Archived</option>
                    </Select>
                  </FormField>
                </div>
              )}
            </div>

            <div className="mt-5 border-t border-[var(--nbos-border-subtle)] pt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <span className="text-xs font-medium uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
                    Server-Derived Progress
                  </span>
                  <p className="text-xs text-[var(--nbos-ink-muted)]">
                    Computed from {project.completed_tasks}/{project.total_tasks}{" "}
                    non-cancelled tasks and {project.completed_milestones}/
                    {project.total_milestones} milestones
                    {project.overdue_tasks > 0
                      ? ` · ${project.overdue_tasks} overdue`
                      : ""}
                  </p>
                </div>
                <span className="font-mono text-xl font-semibold text-[var(--nbos-ink-primary)]">
                  {project.progress_percent}%
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--nbos-surface-2)]">
                <div
                  className="h-full bg-[var(--nbos-accent)] transition-all"
                  style={{ width: `${project.progress_percent}%` }}
                />
              </div>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Left 2 cols: Milestones, Tasks, Comments */}
            <div className="space-y-6 lg:col-span-2">
              <section className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[var(--nbos-ink-primary)]">
                    Milestones ({project.completed_milestones}/
                    {project.total_milestones})
                  </h2>
                  {canWriteProject && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setMilestoneModal(true)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add milestone
                    </Button>
                  )}
                </div>

                {project.milestones.length === 0 ? (
                  <p className="text-xs text-[var(--nbos-ink-muted)]">
                    No milestones defined yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--nbos-border-subtle)]">
                    {project.milestones.map((ms) => (
                      <li
                        key={ms.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-[var(--nbos-ink-primary)]">
                              {ms.title}
                            </span>
                            <Badge
                              tone={
                                ms.status === "completed" ? "success" : "neutral"
                              }
                            >
                              {ms.status}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-xs text-[var(--nbos-ink-muted)]">
                            {ms.due_date
                              ? `Due ${ms.due_date}`
                              : "No due date"}
                            {ms.description ? ` · ${ms.description}` : ""}
                          </p>
                        </div>
                        {canWriteProject && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => toggleMilestone(ms.id, ms.status)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {ms.status === "completed"
                              ? "Reopen"
                              : "Mark complete"}
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[var(--nbos-ink-primary)]">
                    Project Tasks ({project.completed_tasks}/{project.total_tasks})
                  </h2>
                  <Link
                    href="/app/tasks"
                    className="text-xs font-medium text-[var(--nbos-accent)] hover:underline"
                  >
                    Open Task Workspace →
                  </Link>
                </div>

                {project.tasks.length === 0 ? (
                  <p className="text-xs text-[var(--nbos-ink-muted)]">
                    No tasks linked to this project yet. Tasks created here also
                    appear in the Shared Task workspace.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--nbos-border-subtle)]">
                    {project.tasks.map((t) => (
                      <li
                        key={t.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/app/tasks/${t.id}`}
                              className="text-sm font-medium text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                            >
                              {t.title}
                            </Link>
                            <Badge
                              tone={
                                t.status === "completed"
                                  ? "success"
                                  : t.is_overdue
                                  ? "danger"
                                  : "neutral"
                              }
                            >
                              {t.status.replace("_", " ")}
                            </Badge>
                            <Badge
                              tone={
                                t.priority === "urgent"
                                  ? "danger"
                                  : t.priority === "high"
                                  ? "warning"
                                  : "neutral"
                              }
                            >
                              {t.priority}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-xs text-[var(--nbos-ink-muted)]">
                            {t.assignee_name
                              ? `Assigned to ${t.assignee_name}`
                              : "Unassigned"}
                            {t.due_at
                              ? ` · Due ${t.due_at.slice(0, 10)}`
                              : ""}
                            {t.is_overdue ? " · Overdue" : ""}
                          </p>
                        </div>
                        {hasTasksModule && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => toggleTaskStatus(t.id, t.status)}
                          >
                            {t.status === "completed" ? "Reopen" : "Complete"}
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-5">
                <h2 className="mb-3 text-sm font-semibold text-[var(--nbos-ink-primary)]">
                  Project Discussion ({project.comments.length})
                </h2>
                <form onSubmit={handleComment} className="mb-4 space-y-2">
                  <Textarea
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder="Record an update, decision, or blocker..."
                  />
                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      type="submit"
                      disabled={busy || !commentBody.trim()}
                    >
                      Post comment
                    </Button>
                  </div>
                </form>
                <ul className="divide-y divide-[var(--nbos-border-subtle)]">
                  {project.comments.map((c) => (
                    <li key={c.id} className="py-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[var(--nbos-ink-primary)]">
                          {c.author_name}
                        </span>
                        <span className="font-mono text-[var(--nbos-ink-muted)]">
                          {c.created_at.slice(0, 16).replace("T", " ")}
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--nbos-ink-secondary)]">
                        {c.body}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            {/* Right column: Team Members & Activity */}
            <aside className="space-y-6">
              <section className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[var(--nbos-ink-primary)]">
                    Project Members ({project.members.length})
                  </h2>
                  {canManage && canReadOrgMembers && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setMemberModal(true)}
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Add
                    </Button>
                  )}
                </div>
                <ul className="divide-y divide-[var(--nbos-border-subtle)]">
                  {project.members.map((m) => (
                    <li
                      key={m.id}
                      className="flex items-center justify-between py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-medium text-[var(--nbos-ink-primary)]">
                          {m.full_name}
                        </p>
                        <p className="text-[var(--nbos-ink-muted)]">{m.email}</p>
                      </div>
                      <Badge
                        tone={m.project_role === "lead" ? "accent" : "neutral"}
                      >
                        {m.project_role}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-5">
                <h2 className="mb-3 text-sm font-semibold text-[var(--nbos-ink-primary)]">
                  Activity History
                </h2>
                {project.activities.length === 0 ? (
                  <p className="text-xs text-[var(--nbos-ink-muted)]">
                    No activity recorded yet.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {project.activities.map((a) => (
                      <li
                        key={a.id}
                        className="border-l-2 border-[var(--nbos-border-strong)] pl-3 text-xs"
                      >
                        <p className="font-medium text-[var(--nbos-ink-primary)]">
                          {a.summary}
                        </p>
                        <p className="mt-0.5 text-[var(--nbos-ink-muted)]">
                          {a.actor_name} ·{" "}
                          {a.created_at.slice(0, 16).replace("T", " ")}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </aside>
          </div>
        </div>
      ) : null}

      <Dialog
        open={milestoneModal}
        title="Add project milestone"
        onClose={() => setMilestoneModal(false)}
      >
        <form onSubmit={handleCreateMilestone} className="space-y-4">
          <FormField label="Milestone Title" required>
            <Input
              required
              value={msTitle}
              onChange={(e) => setMsTitle(e.target.value)}
              placeholder="UAT Sign-Off"
            />
          </FormField>
          <FormField label="Due Date">
            <Input
              type="date"
              value={msDue}
              onChange={(e) => setMsDue(e.target.value)}
            />
          </FormField>
          <FormField label="Description">
            <Textarea
              value={msDesc}
              onChange={(e) => setMsDesc(e.target.value)}
              placeholder="Acceptance criteria for this milestone..."
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setMilestoneModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Save milestone
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={taskModal}
        title="Create project task"
        description="Creates a shared task linked to this project and optional milestone."
        onClose={() => setTaskModal(false)}
      >
        <form onSubmit={handleCreateTask} className="space-y-4">
          <FormField label="Task Title" required>
            <Input
              required
              minLength={2}
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Configure invoice templates"
            />
          </FormField>
          <FormField label="Description">
            <Textarea
              value={taskDesc}
              onChange={(e) => setTaskDesc(e.target.value)}
            />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Priority">
              <Select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value)}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </FormField>
            <FormField label="Due Date">
              <Input
                type="date"
                value={taskDue}
                onChange={(e) => setTaskDue(e.target.value)}
              />
            </FormField>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Assignee">
              <Select
                value={taskAssignee}
                onChange={(e) => setTaskAssignee(e.target.value)}
              >
                <option value="">Unassigned</option>
                {(data.orgMembers.length > 0
                  ? data.orgMembers
                  : project?.members ?? []
                ).map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.full_name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Milestone">
              <Select
                value={taskMilestone}
                onChange={(e) => setTaskMilestone(e.target.value)}
              >
                <option value="">No milestone</option>
                {project?.milestones.map((ms) => (
                  <option key={ms.id} value={ms.id}>
                    {ms.title}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setTaskModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Create task
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={memberModal}
        title="Add project member"
        onClose={() => setMemberModal(false)}
      >
        <form onSubmit={handleAddMember} className="space-y-4">
          <FormField label="Organization Member" required>
            <Select
              required
              value={newMemberUserId}
              onChange={(e) => setNewMemberUserId(e.target.value)}
            >
              <option value="">Select member...</option>
              {data.orgMembers.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.full_name} ({m.role_name})
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Project Role">
            <Select
              value={newMemberRole}
              onChange={(e) => setNewMemberRole(e.target.value)}
            >
              <option value="lead">Lead</option>
              <option value="contributor">Contributor</option>
              <option value="viewer">Viewer (read-only)</option>
            </Select>
          </FormField>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setMemberModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Save member
            </Button>
          </div>
        </form>
      </Dialog>
    </AppShell>
  );
}
