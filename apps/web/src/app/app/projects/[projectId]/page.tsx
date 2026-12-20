"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Milestone,
  Plus,
  ShieldAlert,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import { useUserPreferences } from "@/lib/preferences-context";
import {
  PRIORITIES,
  VALID_PROJECT_TRANSITIONS,
  formatEnumLabel,
  formatOrgDisplayDate,
  orgDateInputToDueIso,
} from "@/lib/project-task-utils";
import type {
  ERPCustomerRead,
  ERPSaleRead,
  MemberRead,
  OrganizationRead,
  PaginatedResponse,
  ProjectDetailRead,
  ProjectMilestoneRead,
  TaskRead,
} from "@/lib/types";
import { AppShell } from "@/components/shell/app-shell";
import { emitWorkspaceMutated } from "@/components/shell/quick-create-modal";
import { Badge } from "@/components/ui/badge";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Dialog } from "@/components/ui/dialog";
import {
  FormField,
  Input,
  Select,
  Textarea,
  ValidationMessage,
} from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { ProgressBar } from "@/components/ui/progress";
import { SectionTabs } from "@/components/ui/section-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";
import { useToast } from "@/components/ui/toast";
import {
  ModuleAccessGuard,
  formatDisplayDateTime,
  formatMoney,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";

type DetailTab =
  | "overview"
  | "tasks"
  | "milestones"
  | "timeline"
  | "members"
  | "activity";

const VALID_TABS: readonly DetailTab[] = [
  "overview",
  "tasks",
  "milestones",
  "timeline",
  "members",
  "activity",
];

function getInitialTab(): DetailTab {
  if (typeof window === "undefined") return "overview";
  const raw = new URLSearchParams(window.location.search).get("tab");
  return VALID_TABS.includes(raw as DetailTab)
    ? (raw as DetailTab)
    : "overview";
}

export default function ProjectDetailPage() {
  return (
    <ModuleAccessGuard
      moduleCode="projects"
      moduleName="Project Workspace"
      permission="projects.read"
      loadingLabel="Loading project workspace..."
    >
      <ProjectDetailInner />
    </ModuleAccessGuard>
  );
}

function ProjectDetailInner() {
  const params = useParams<{ projectId: string }>();
  const router = useRouter();
  const { activeOrgId, user, hasPermission, isModuleEnabled } = useAuth();
  const { prefs } = useUserPreferences();
  const toast = useToast();
  const orgId = activeOrgId ?? "";
  const projectId = params.projectId;

  const canWrite = hasPermission("projects.write");
  const canManage = hasPermission("projects.manage");
  const canDelete = hasPermission("projects.delete");
  const canReadMembers = hasPermission("members.read");
  const canWriteTasks =
    isModuleEnabled("tasks") && hasPermission("tasks.write");
  const canReadErp =
    isModuleEnabled("erp_core") && hasPermission("erp_core.read");
  const canReadCrm = isModuleEnabled("crm") && hasPermission("crm.read");

  const [tab, setTab] = useState<DetailTab>(getInitialTab);
  const [taskStatusFilter, setTaskStatusFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  // Edit project dialog
  const [editProjectOpen, setEditProjectOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editPriority, setEditPriority] = useState("medium");
  const [editOwnerId, setEditOwnerId] = useState("");
  const [editCustomerId, setEditCustomerId] = useState("");
  const [editSaleId, setEditSaleId] = useState("");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [deleteProjectOpen, setDeleteProjectOpen] = useState(false);

  // Task create dialog
  const [taskModal, setTaskModal] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDesc, setTaskDesc] = useState("");
  const [taskPriority, setTaskPriority] = useState("medium");
  const [taskStart, setTaskStart] = useState("");
  const [taskDue, setTaskDue] = useState("");
  const [taskHours, setTaskHours] = useState("");
  const [taskAssignee, setTaskAssignee] = useState("");
  const [taskMilestone, setTaskMilestone] = useState("");

  // Milestone create/edit/delete
  const [milestoneModal, setMilestoneModal] = useState(false);
  const [editingMilestone, setEditingMilestone] =
    useState<ProjectMilestoneRead | null>(null);
  const [msTitle, setMsTitle] = useState("");
  const [msDesc, setMsDesc] = useState("");
  const [msDue, setMsDue] = useState("");
  const [msOwnerId, setMsOwnerId] = useState("");
  const [deleteMsTarget, setDeleteMsTarget] =
    useState<ProjectMilestoneRead | null>(null);

  // Member add
  const [memberModal, setMemberModal] = useState(false);
  const [newMemberUserId, setNewMemberUserId] = useState("");
  const [newMemberRole, setNewMemberRole] = useState("contributor");

  // Comments create/edit/delete
  const [commentBody, setCommentBody] = useState("");
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentBody, setEditingCommentBody] = useState("");

  const { data, loading, error, reload } = useAsyncResource<{
    org: OrganizationRead | null;
    project: ProjectDetailRead | null;
    members: MemberRead[];
    customers: ERPCustomerRead[];
    sales: ERPSaleRead[];
  }>(
    async () => {
      const [org, project, membersRes, customersRes, salesRes] =
        await Promise.all([
          apiFetch<OrganizationRead>(`/api/v1/organizations/${orgId}`).catch(
            () => null
          ),
          apiFetch<ProjectDetailRead>(
            `/api/v1/organizations/${orgId}/projects/${projectId}`
          ),
          canReadMembers
            ? apiFetch<MemberRead[] | PaginatedResponse<MemberRead>>(
                `/api/v1/organizations/${orgId}/members`
              ).catch(() => null)
            : Promise.resolve(null),
          canReadErp
            ? apiFetch<PaginatedResponse<ERPCustomerRead>>(
                `/api/v1/organizations/${orgId}/erp/customers?limit=100`
              ).catch(() => null)
            : Promise.resolve(null),
          canReadErp
            ? apiFetch<PaginatedResponse<ERPSaleRead>>(
                `/api/v1/organizations/${orgId}/erp/sales?limit=100`
              ).catch(() => null)
            : Promise.resolve(null),
        ]);
      return {
        org,
        project,
        members: Array.isArray(membersRes)
          ? membersRes
          : (membersRes?.items ?? []),
        customers: customersRes?.items ?? [],
        sales: salesRes?.items ?? [],
      };
    },
    { org: null, project: null, members: [], customers: [], sales: [] },
    Boolean(orgId && projectId),
    [orgId, projectId, canReadMembers, canReadErp]
  );

  const project = data.project;
  const orgTz = data.org?.timezone ?? "UTC";

  const isClosed = Boolean(
    project &&
      ["completed", "cancelled", "archived"].includes(project.status)
  );
  const callerMember = project?.members.find((m) => m.user_id === user?.id);
  const isViewerOnly =
    Boolean(
      project &&
        !canManage &&
        project.owner_user_id !== user?.id &&
        callerMember?.project_role === "viewer"
    );
  const effectiveCanEdit = canWrite && !isViewerOnly && !isClosed;
  const canComment = Boolean(
    project && !isClosed && (canManage || project.owner_user_id === user?.id || Boolean(callerMember))
  );

  const openEditProjectModal = () => {
    if (!project) return;
    setEditName(project.name);
    setEditDesc(project.description);
    setEditPriority(project.priority ?? "medium");
    setEditOwnerId(project.owner_user_id ?? "");
    setEditCustomerId(project.customer_id ?? "");
    setEditSaleId(project.erp_sale_id ?? "");
    setEditStart(project.start_date ?? "");
    setEditEnd(project.target_end_date ?? "");
    setMutationError(null);
    setEditProjectOpen(true);
  };

  const handleSaveProject = async (e: FormEvent) => {
    e.preventDefault();
    if (!project) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/projects/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editName.trim(),
          description: editDesc.trim(),
          priority: editPriority,
          owner_user_id: editOwnerId || undefined,
          customer_id: editCustomerId || null,
          clear_customer: !editCustomerId && Boolean(project.customer_id),
          erp_sale_id: editSaleId || null,
          clear_erp_sale: !editSaleId && Boolean(project.erp_sale_id),
          start_date: editStart || null,
          clear_start_date: !editStart && Boolean(project.start_date),
          target_end_date: editEnd || null,
          clear_target_end_date: !editEnd && Boolean(project.target_end_date),
        }),
      });
      setEditProjectOpen(false);
      toast.success("Project updated", "Metadata persisted.");
      emitWorkspaceMutated();
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Could not save project."
      );
    } finally {
      setBusy(false);
    }
  };

  const changeProjectStatus = async (nextStatus: string) => {
    if (!project) return;
    setBusy(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/projects/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      toast.success(
        "Project status updated",
        `Now ${formatEnumLabel(nextStatus)}`
      );
      emitWorkspaceMutated();
      reload();
    } catch (err) {
      toast.error(
        "Status transition blocked",
        err instanceof ApiClientError ? err.message : "Transition rejected."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!project) return;
    setBusy(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/projects/${project.id}`, {
        method: "DELETE",
      });
      toast.success("Project deleted", project.code);
      emitWorkspaceMutated();
      router.push("/app/projects");
    } catch (err) {
      toast.error(
        "Delete failed",
        err instanceof ApiClientError ? err.message : "Could not delete project."
      );
    } finally {
      setBusy(false);
      setDeleteProjectOpen(false);
    }
  };

  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!project) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/projects/${project.id}/tasks`, {
        method: "POST",
        body: JSON.stringify({
          title: taskTitle.trim(),
          description: taskDesc.trim(),
          priority: taskPriority,
          start_date: taskStart || null,
          due_at: orgDateInputToDueIso(taskDue, orgTz),
          estimated_hours: taskHours.trim() || null,
          assignee_user_id: taskAssignee || null,
          milestone_id: taskMilestone || null,
        }),
      });
      setTaskModal(false);
      setTaskTitle("");
      setTaskDesc("");
      setTaskStart("");
      setTaskDue("");
      setTaskHours("");
      setTaskAssignee("");
      setTaskMilestone("");
      toast.success("Project task created", "Project progress recalculated.");
      emitWorkspaceMutated();
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Could not create task."
      );
    } finally {
      setBusy(false);
    }
  };

  const updateProjectTaskStatus = async (taskId: string, statusVal: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/tasks/${taskId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: statusVal }),
      });
      toast.success("Task updated", formatEnumLabel(statusVal));
      emitWorkspaceMutated();
      reload();
    } catch (err) {
      toast.error(
        "Update rejected",
        err instanceof ApiClientError ? err.message : "Could not update task."
      );
    } finally {
      setBusy(false);
    }
  };

  const openCreateMilestone = () => {
    setEditingMilestone(null);
    setMsTitle("");
    setMsDesc("");
    setMsDue("");
    setMsOwnerId("");
    setMutationError(null);
    setMilestoneModal(true);
  };

  const openEditMilestone = (ms: ProjectMilestoneRead) => {
    setEditingMilestone(ms);
    setMsTitle(ms.title);
    setMsDesc(ms.description);
    setMsDue(ms.due_date ?? "");
    setMsOwnerId(ms.owner_user_id ?? "");
    setMutationError(null);
    setMilestoneModal(true);
  };

  const handleSaveMilestone = async (e: FormEvent) => {
    e.preventDefault();
    if (!project) return;
    setBusy(true);
    setMutationError(null);
    try {
      if (editingMilestone) {
        await apiFetch(
          `/api/v1/organizations/${orgId}/projects/${project.id}/milestones/${editingMilestone.id}`,
          {
            method: "PATCH",
            body: JSON.stringify({
              title: msTitle.trim(),
              description: msDesc.trim(),
              due_date: msDue || null,
              clear_due_date: !msDue && Boolean(editingMilestone.due_date),
              owner_user_id: msOwnerId || null,
              clear_owner: !msOwnerId && Boolean(editingMilestone.owner_user_id),
            }),
          }
        );
        toast.success("Milestone updated", msTitle.trim());
      } else {
        await apiFetch(
          `/api/v1/organizations/${orgId}/projects/${project.id}/milestones`,
          {
            method: "POST",
            body: JSON.stringify({
              title: msTitle.trim(),
              description: msDesc.trim(),
              due_date: msDue || null,
              owner_user_id: msOwnerId || null,
            }),
          }
        );
        toast.success("Milestone created", msTitle.trim());
      }
      setMilestoneModal(false);
      emitWorkspaceMutated();
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Could not save milestone."
      );
    } finally {
      setBusy(false);
    }
  };

  const toggleMilestoneStatus = async (ms: ProjectMilestoneRead) => {
    if (!project) return;
    setBusy(true);
    try {
      const next = ms.status === "completed" ? "open" : "completed";
      await apiFetch(
        `/api/v1/organizations/${orgId}/projects/${project.id}/milestones/${ms.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: next }),
        }
      );
      toast.success("Milestone updated", next);
      emitWorkspaceMutated();
      reload();
    } catch (err) {
      toast.error(
        "Milestone update blocked",
        err instanceof ApiClientError ? err.message : "Update failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteMilestone = async () => {
    if (!project || !deleteMsTarget) return;
    setBusy(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/projects/${project.id}/milestones/${deleteMsTarget.id}`,
        { method: "DELETE" }
      );
      toast.success("Milestone deleted", deleteMsTarget.title);
      setDeleteMsTarget(null);
      emitWorkspaceMutated();
      reload();
    } catch (err) {
      toast.error(
        "Delete failed",
        err instanceof ApiClientError ? err.message : "Could not delete milestone."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!project) return;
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
      setMemberModal(false);
      setNewMemberUserId("");
      toast.success("Member added to project");
      emitWorkspaceMutated();
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Could not add member."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateMemberRole = async (userId: string, role: string) => {
    if (!project) return;
    setBusy(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/projects/${project.id}/members/${userId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ project_role: role }),
        }
      );
      toast.success("Project role updated", role);
      reload();
    } catch (err) {
      toast.error(
        "Role change blocked",
        err instanceof ApiClientError ? err.message : "Update failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (userId: string) => {
    if (!project) return;
    setBusy(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/projects/${project.id}/members/${userId}`,
        { method: "DELETE" }
      );
      toast.success("Member removed");
      reload();
    } catch (err) {
      toast.error(
        "Removal blocked",
        err instanceof ApiClientError ? err.message : "Cannot remove member."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!project || !commentBody.trim()) return;
    setBusy(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/projects/${project.id}/comments`,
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
        err instanceof ApiClientError ? err.message : "Could not post comment."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCommentEdit = async (commentId: string) => {
    if (!project || !editingCommentBody.trim()) return;
    setBusy(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/projects/${project.id}/comments/${commentId}`,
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
      setBusy(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!project) return;
    setBusy(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/projects/${project.id}/comments/${commentId}`,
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
      setBusy(false);
    }
  };

  if (loading && !project) {
    return (
      <AppShell title="Project Workspace">
        <LoadingState label="Loading project workspace..." />
      </AppShell>
    );
  }

  if (error || !project) {
    return (
      <AppShell title="Project Workspace">
        <ErrorState
          title="Project unavailable"
          message={
            error ??
            "This project could not be loaded or you do not have membership access."
          }
          onRetry={reload}
        />
      </AppShell>
    );
  }

  const allowedTransitions = VALID_PROJECT_TRANSITIONS[project.status] ?? [];
  const filteredTasks = project.tasks.filter((t) =>
    taskStatusFilter ? t.status === taskStatusFilter : true
  );
  const nonCancelledTasks = project.tasks.filter(
    (t) => t.status !== "cancelled"
  );
  const openTasksCount = nonCancelledTasks.filter(
    (t) => t.status !== "completed"
  ).length;
  const blockedTasksCount = nonCancelledTasks.filter(
    (t) => t.status === "blocked"
  ).length;

  const scheduleEvents: {
    id: string;
    dateKey: string;
    kind: "Project" | "Milestone" | "Task";
    title: string;
    meta: string;
    status: string;
    href?: string;
  }[] = [];
  if (project.start_date) {
    scheduleEvents.push({
      id: "proj-start",
      dateKey: project.start_date,
      kind: "Project",
      title: `${project.code} Start Date`,
      meta: "Project kickoff target",
      status: project.status,
    });
  }
  if (project.target_end_date) {
    scheduleEvents.push({
      id: "proj-end",
      dateKey: project.target_end_date,
      kind: "Project",
      title: `${project.code} Target Completion`,
      meta: project.is_delayed ? "Target passed (delayed)" : "Target end date",
      status: project.is_delayed ? "overdue" : project.status,
    });
  }
  for (const ms of project.milestones) {
    if (ms.due_date) {
      scheduleEvents.push({
        id: `ms-${ms.id}`,
        dateKey: ms.due_date,
        kind: "Milestone",
        title: ms.title,
        meta: `${ms.completed_tasks ?? 0}/${ms.total_tasks ?? 0} tasks done`,
        status: ms.is_overdue ? "overdue" : ms.status,
      });
    }
  }
  for (const t of project.tasks) {
    const tDate = t.due_at
      ? t.due_at.slice(0, 10)
      : t.start_date ?? null;
    if (tDate) {
      scheduleEvents.push({
        id: `task-${t.id}`,
        dateKey: tDate,
        kind: "Task",
        title: t.title,
        meta: `${t.assignee_name || "Unassigned"} · ${t.priority}`,
        status: t.is_overdue ? "overdue" : t.status,
        href: `/app/tasks/${t.id}`,
      });
    }
  }
  scheduleEvents.sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  const renderTaskRow = (t: TaskRead) => (
    <li
      key={t.id}
      className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Link
            href={`/app/tasks/${t.id}`}
            className="font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
          >
            {t.title}
          </Link>
          {t.milestone_title && (
            <Badge tone="info">{t.milestone_title}</Badge>
          )}
          {t.is_blocked_by_dependencies && (
            <Badge tone="danger">dependency blocked</Badge>
          )}
        </div>
        <p className="text-[11px] text-[var(--nbos-ink-muted)]">
          Assignee: {t.assignee_name || "Unassigned"} · Priority: {t.priority}
          {t.due_at
            ? ` · Due ${formatOrgDisplayDate(t.due_at, prefs.dateFormat, orgTz)}`
            : ""}
          {t.estimated_hours ? ` · ${t.estimated_hours}h` : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={t.is_overdue ? "danger" : getStatusBadgeTone(t.status)}>
          {t.is_overdue ? "overdue" : formatEnumLabel(t.status)}
        </Badge>
        {effectiveCanEdit &&
          hasPermission("tasks.write") &&
          t.status !== "completed" &&
          t.status !== "cancelled" &&
          t.status !== "blocked" && (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => void updateProjectTaskStatus(t.id, "completed")}
          >
            Complete
          </Button>
        )}
      </div>
    </li>
  );

  return (
    <AppShell
      title={`${project.code} — ${project.name}`}
      subtitle={`Owner: ${project.owner_name ?? "Unassigned"} · ${
        project.customer_name ? `Customer: ${project.customer_name} · ` : ""
      }${project.progress_percent}% derived completion`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {effectiveCanEdit && (
            <>
              <Button
                size="sm"
                variant="secondary"
                onClick={openEditProjectModal}
              >
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                Edit project
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={openCreateMilestone}
              >
                <Milestone className="h-3.5 w-3.5" aria-hidden="true" />
                New milestone
              </Button>
              {canWriteTasks && (
                <Button size="sm" onClick={() => setTaskModal(true)}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add task
                </Button>
              )}
            </>
          )}
          {canWrite && allowedTransitions.length > 0 && (
            <Select
              aria-label="Project status transition"
              value={project.status}
              disabled={busy || isViewerOnly}
              onChange={(e) => {
                if (e.target.value !== project.status) {
                  void changeProjectStatus(e.target.value);
                }
              }}
              className="h-8 !w-auto min-w-[140px] text-xs"
            >
              <option value={project.status}>
                Status: {formatEnumLabel(project.status)}
              </option>
              {allowedTransitions.map((nextSt) => (
                <option key={nextSt} value={nextSt}>
                  Move to {formatEnumLabel(nextSt)}
                </option>
              ))}
            </Select>
          )}
          {canDelete && (
            <Button
              size="sm"
              variant="danger"
              onClick={() => setDeleteProjectOpen(true)}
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
            { label: "Projects", href: "/app/projects" },
            { label: `${project.code} — ${project.name}` },
          ]}
        />

        {isClosed && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-2)] px-4 py-3 text-xs"
          >
            <div className="flex items-center gap-2 text-[var(--nbos-ink-secondary)]">
              <ShieldAlert className="h-4 w-4 text-[var(--nbos-warning)]" aria-hidden="true" />
              <span>
                This project is <strong>{formatEnumLabel(project.status)}</strong>. Ordinary task, milestone, and metadata modifications are locked until reopened.
              </span>
            </div>
            {canWrite && !isViewerOnly && (
              <Button
                size="sm"
                variant="secondary"
                loading={busy}
                onClick={() => void changeProjectStatus("active")}
              >
                Reopen to Active
              </Button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge tone={getStatusBadgeTone(project.status)}>
            {formatEnumLabel(project.status)}
          </Badge>
          <Badge tone={getStatusBadgeTone(project.priority ?? "medium")}>
            {project.priority ?? "medium"} priority
          </Badge>
          {project.is_delayed && <Badge tone="danger">Delayed</Badge>}
          {project.customer_id && (
            <Link
              href={
                canReadErp
                  ? `/app/erp/customers/${project.customer_id}`
                  : "/app/projects"
              }
              className="inline-flex items-center gap-1 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-2.5 py-1 font-medium text-[var(--nbos-ink-secondary)] hover:border-[var(--nbos-accent)] hover:text-[var(--nbos-accent)]"
            >
              <span>Customer: {project.customer_name}</span>
              {canReadErp && <ArrowUpRight className="h-3 w-3" aria-hidden="true" />}
            </Link>
          )}
          {project.source_deal_id && canReadCrm && (
            <Link
              href={`/app/crm/deals/${project.source_deal_id}`}
              className="inline-flex items-center gap-1 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-2.5 py-1 font-medium text-[var(--nbos-ink-secondary)] hover:border-[var(--nbos-accent)] hover:text-[var(--nbos-accent)]"
            >
              <span>Source Deal: {project.source_deal_title ?? "View Deal"}</span>
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          )}
          {project.erp_sale_id && canReadErp && (
            <Link
              href={`/app/erp/sales/${project.erp_sale_id}`}
              className="inline-flex items-center gap-1 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-2.5 py-1 font-medium text-[var(--nbos-ink-secondary)] hover:border-[var(--nbos-accent)] hover:text-[var(--nbos-accent)]"
            >
              <span>
                ERP Sale: {project.erp_sale_reference} ({project.erp_sale_status})
              </span>
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          )}
        </div>

        <SectionTabs
          ariaLabel="Project detail tabs"
          value={tab}
          onChange={setTab}
          tabs={[
            { code: "overview", label: "Overview" },
            { code: "tasks", label: "Tasks", count: project.tasks.length },
            { code: "milestones", label: "Milestones", count: project.milestones.length },
            { code: "timeline", label: "Timeline", count: scheduleEvents.length },
            { code: "members", label: "Members", count: project.members.length },
            { code: "activity", label: "Activity & Finance" },
          ]}
        />

        {tab === "overview" && (
          <div className="space-y-6">
            <div className="grid gap-4 lg:grid-cols-4">
              <PagePanel title="Derived Progress">
                <p className="nbos-num text-2xl font-bold text-[var(--nbos-ink-primary)]">
                  {project.progress_percent}%
                </p>
                <div className="mt-2">
                  <ProgressBar
                    value={project.progress_percent}
                    showValue={false}
                    label="Project progress"
                  />
                </div>
                <p className="mt-2 text-[11px] text-[var(--nbos-ink-muted)]">
                  Calculated from {project.completed_tasks}/
                  {project.total_tasks} non-cancelled tasks.
                </p>
              </PagePanel>
              <PagePanel title="Task Breakdown">
                <p className="nbos-num text-2xl font-bold text-[var(--nbos-ink-primary)]">
                  {openTasksCount} open
                </p>
                <p className="mt-1 text-xs text-[var(--nbos-ink-secondary)]">
                  {project.completed_tasks} completed · {blockedTasksCount} blocked
                </p>
                <p className="mt-1 text-xs font-medium text-[var(--nbos-danger)]">
                  {project.overdue_tasks} overdue
                </p>
              </PagePanel>
              <PagePanel title="Milestones">
                <p className="nbos-num text-2xl font-bold text-[var(--nbos-ink-primary)]">
                  {project.completed_milestones}/{project.total_milestones}
                </p>
                <p className="mt-1 text-xs text-[var(--nbos-ink-secondary)]">
                  {(project.overdue_milestones ?? 0) > 0
                    ? `${project.overdue_milestones} overdue checkpoint(s)`
                    : "All milestones on track"}
                </p>
              </PagePanel>
              <PagePanel title="Schedule & Team">
                <p className="nbos-mono text-xs font-semibold text-[var(--nbos-ink-primary)]">
                  {project.start_date
                    ? formatOrgDisplayDate(project.start_date, prefs.dateFormat, orgTz)
                    : "No start"}{" "}
                  →{" "}
                  {project.target_end_date
                    ? formatOrgDisplayDate(project.target_end_date, prefs.dateFormat, orgTz)
                    : "No target"}
                </p>
                <p className="mt-2 text-xs text-[var(--nbos-ink-secondary)]">
                  {project.members.length} team member
                  {project.members.length === 1 ? "" : "s"}
                </p>
              </PagePanel>
            </div>

            {project.description && (
              <PagePanel title="Scope & Description">
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--nbos-ink-secondary)]">
                  {project.description}
                </p>
              </PagePanel>
            )}

            <PagePanel
              title={`Project Tasks (${project.tasks.length})`}
              subtitle="Create and complete tasks directly within this delivery scope."
              action={
                <button
                  type="button"
                  onClick={() => setTab("tasks")}
                  className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline cursor-pointer"
                >
                  Filter & manage →
                </button>
              }
            >
              {project.tasks.length === 0 ? (
                <p className="text-xs text-[var(--nbos-ink-muted)]">
                  No tasks linked to this project yet.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--nbos-border-subtle)]">
                  {project.tasks.map(renderTaskRow)}
                </ul>
              )}
            </PagePanel>

            <div className="grid gap-6 lg:grid-cols-2">
              <PagePanel
                title={`Milestones (${project.milestones.length})`}
                action={
                  <button
                    type="button"
                    onClick={() => setTab("milestones")}
                    className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline cursor-pointer"
                  >
                    Manage milestones →
                  </button>
                }
              >
                {project.milestones.length === 0 ? (
                  <p className="text-xs text-[var(--nbos-ink-muted)]">
                    No milestones defined yet.
                  </p>
                ) : (
                  <ul className="space-y-2.5 text-xs">
                    {project.milestones.slice(0, 5).map((ms) => (
                      <li
                        key={ms.id}
                        className="flex items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[var(--nbos-ink-primary)]">
                            {ms.title}
                          </p>
                          <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                            {ms.completed_tasks ?? 0}/{ms.total_tasks ?? 0} tasks
                            {ms.due_date
                              ? ` · Due ${formatOrgDisplayDate(ms.due_date, prefs.dateFormat, orgTz)}`
                              : ""}
                          </p>
                        </div>
                        <Badge
                          tone={
                            ms.is_overdue
                              ? "danger"
                              : ms.status === "completed"
                                ? "success"
                                : "info"
                          }
                        >
                          {ms.is_overdue ? "overdue" : ms.status}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </PagePanel>

              <PagePanel
                title="Recent Activity"
                action={
                  <button
                    type="button"
                    onClick={() => setTab("activity")}
                    className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline cursor-pointer"
                  >
                    Comments & logs →
                  </button>
                }
              >
                {project.activities.length === 0 ? (
                  <p className="text-xs text-[var(--nbos-ink-muted)]">
                    No activity recorded yet.
                  </p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {project.activities.slice(0, 5).map((a) => (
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
        )}

        {tab === "tasks" && (
          <PagePanel
            title={`Project Tasks (${filteredTasks.length})`}
            subtitle="Tasks scoped to this project workspace."
            action={
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  aria-label="Filter project tasks"
                  value={taskStatusFilter}
                  onChange={(e) => setTaskStatusFilter(e.target.value)}
                  className="h-8 !w-auto min-w-[130px] text-xs"
                >
                  <option value="">All statuses</option>
                  <option value="todo">To Do</option>
                  <option value="in_progress">In Progress</option>
                  <option value="in_review">In Review</option>
                  <option value="blocked">Blocked</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </Select>
              </div>
            }
          >
            {filteredTasks.length === 0 ? (
              <p className="text-xs text-[var(--nbos-ink-muted)]">
                No tasks match the current filter.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--nbos-border-subtle)]">
                {filteredTasks.map(renderTaskRow)}
              </ul>
            )}
          </PagePanel>
        )}

        {tab === "milestones" && (
          <PagePanel
            title={`Delivery Milestones (${project.milestones.length})`}
            subtitle="Target checkpoints track accountability independently from executable tasks."
          >
            {project.milestones.length === 0 ? (
              <EmptyState
                title="No milestones defined"
                description="Add delivery checkpoints with due dates and owners."
                action={
                  effectiveCanEdit ? (
                    <Button size="sm" onClick={openCreateMilestone}>
                      Create first milestone
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <ul className="space-y-3">
                {project.milestones.map((ms) => (
                  <li
                    key={ms.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-3 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[var(--nbos-ink-primary)]">
                          {ms.title}
                        </span>
                        <Badge
                          tone={
                            ms.is_overdue
                              ? "danger"
                              : ms.status === "completed"
                                ? "success"
                                : "info"
                          }
                        >
                          {ms.is_overdue ? "overdue" : ms.status}
                        </Badge>
                      </div>
                      {ms.description && (
                        <p className="text-[var(--nbos-ink-secondary)]">
                          {ms.description}
                        </p>
                      )}
                      <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                        Owner: {ms.owner_name || "Unassigned"} ·{" "}
                        {ms.completed_tasks ?? 0}/{ms.total_tasks ?? 0} linked tasks completed
                        {ms.due_date
                          ? ` · Due ${formatOrgDisplayDate(ms.due_date, prefs.dateFormat, orgTz)}`
                          : " · No target date"}
                      </p>
                    </div>
                    {effectiveCanEdit && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void toggleMilestoneStatus(ms)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {ms.status === "completed" ? "Reopen" : "Complete"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Edit ${ms.title}`}
                          onClick={() => openEditMilestone(ms)}
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Delete ${ms.title}`}
                          onClick={() => setDeleteMsTarget(ms)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-[var(--nbos-danger)]" aria-hidden="true" />
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </PagePanel>
        )}

        {tab === "timeline" && (
          <PagePanel
            title="Project Schedule Timeline"
            subtitle="Chronological checkpoints derived from project start/end dates, milestones, and scheduled tasks."
          >
            {scheduleEvents.length === 0 ? (
              <EmptyState
                icon={<CalendarClock className="h-5 w-5" aria-hidden="true" />}
                title="No scheduled dates yet"
                description="Add a project start/target date, milestone due dates, or task deadlines to build the project schedule."
              />
            ) : (
              <ol className="space-y-3 border-l-2 border-[var(--nbos-border-strong)] pl-4">
                {scheduleEvents.map((ev) => (
                  <li key={ev.id} className="relative flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="nbos-mono font-semibold text-[var(--nbos-ink-primary)]">
                          {formatOrgDisplayDate(ev.dateKey, prefs.dateFormat, orgTz)}
                        </span>
                        <Badge tone="neutral">{ev.kind}</Badge>
                        {ev.href ? (
                          <Link
                            href={ev.href}
                            className="font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                          >
                            {ev.title}
                          </Link>
                        ) : (
                          <span className="font-semibold text-[var(--nbos-ink-primary)]">
                            {ev.title}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--nbos-ink-muted)]">
                        {ev.meta}
                      </p>
                    </div>
                    <Badge tone={getStatusBadgeTone(ev.status)}>
                      {formatEnumLabel(ev.status)}
                    </Badge>
                  </li>
                ))}
              </ol>
            )}
          </PagePanel>
        )}

        {tab === "members" && (
          <PagePanel
            title={`Project Members (${project.members.length})`}
            subtitle="Only active organization members can be added; organization RBAC permissions remain authoritative."
            action={
              canManage && !isClosed ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setMutationError(null);
                    setMemberModal(true);
                  }}
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add member
                </Button>
              ) : undefined
            }
          >
            <ul className="divide-y divide-[var(--nbos-border-subtle)] text-xs">
              {project.members.map((m) => {
                const isProjOwner = project.owner_user_id === m.user_id;
                return (
                  <li
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <p className="font-semibold text-[var(--nbos-ink-primary)]">
                        {m.full_name} {isProjOwner ? "(Owner)" : ""}
                      </p>
                      <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                        {m.email}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {canManage && !isClosed && !isProjOwner ? (
                        <>
                          <Select
                            aria-label={`Project role for ${m.full_name}`}
                            value={m.project_role}
                            disabled={busy}
                            onChange={(e) =>
                              void handleUpdateMemberRole(m.user_id, e.target.value)
                            }
                            className="h-8 !w-auto min-w-[125px] text-xs"
                          >
                            <option value="lead">lead</option>
                            <option value="contributor">contributor</option>
                            <option value="viewer">viewer</option>
                          </Select>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Remove ${m.full_name}`}
                            onClick={() => void handleRemoveMember(m.user_id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[var(--nbos-danger)]" aria-hidden="true" />
                          </Button>
                        </>
                      ) : (
                        <Badge tone="neutral">{m.project_role}</Badge>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </PagePanel>
        )}

        {tab === "activity" && (
          <div className="grid gap-6 lg:grid-cols-2">
            {project.financial_context && (
              <PagePanel
                title="Billing & Financial Context"
                subtitle="Visible only to members holding Finance read permissions."
                className="lg:col-span-2"
              >
                <div className="mb-4 grid gap-3 sm:grid-cols-3 text-xs">
                  <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-3">
                    <p className="text-[10px] font-semibold uppercase text-[var(--nbos-ink-muted)]">
                      Total Invoiced
                    </p>
                    <p className="nbos-num mt-1 text-base font-bold text-[var(--nbos-ink-primary)]">
                      {formatMoney(
                        project.financial_context.total_invoiced,
                        project.financial_context.currency
                      )}
                    </p>
                  </div>
                  <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-3">
                    <p className="text-[10px] font-semibold uppercase text-[var(--nbos-ink-muted)]">
                      Total Collected
                    </p>
                    <p className="nbos-num mt-1 text-base font-bold text-[var(--nbos-success)]">
                      {formatMoney(
                        project.financial_context.total_paid,
                        project.financial_context.currency
                      )}
                    </p>
                  </div>
                  <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-3">
                    <p className="text-[10px] font-semibold uppercase text-[var(--nbos-ink-muted)]">
                      Outstanding Balance
                    </p>
                    <p className="nbos-num mt-1 text-base font-bold text-[var(--nbos-warning)]">
                      {formatMoney(
                        project.financial_context.outstanding_balance,
                        project.financial_context.currency
                      )}
                    </p>
                  </div>
                </div>
                <ul className="divide-y divide-[var(--nbos-border-subtle)] text-xs">
                  {project.financial_context.invoices.map((inv) => (
                    <li
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <Link
                        href={`/app/finance/invoices/${inv.id}`}
                        className="font-semibold text-[var(--nbos-accent)] hover:underline"
                      >
                        {inv.invoice_number}
                      </Link>
                      <span className="nbos-mono text-[var(--nbos-ink-secondary)]">
                        {formatMoney(inv.total_amount, inv.currency)} · Balance{" "}
                        {formatMoney(inv.balance_due, inv.currency)}
                      </span>
                      <Badge tone={inv.is_overdue ? "danger" : getStatusBadgeTone(inv.status)}>
                        {inv.is_overdue ? "overdue" : inv.status}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </PagePanel>
            )}

            <PagePanel title={`Project Discussion (${project.comments.length})`}>
              <ul className="mb-4 space-y-2.5 text-xs">
                {project.comments.length === 0 ? (
                  <li className="text-[var(--nbos-ink-muted)]">
                    No project notes posted yet.
                  </li>
                ) : (
                  project.comments.map((c) => {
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
                              onChange={(e) => setEditingCommentBody(e.target.value)}
                            />
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                loading={busy}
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
                            {(isMine || canManage) && (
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
              {canComment && (
                <form onSubmit={(e) => void handleAddComment(e)} className="space-y-2">
                  <Textarea
                    aria-label="Project comment"
                    rows={2}
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder="Share project updates or delivery notes..."
                  />
                  <Button
                    size="sm"
                    type="submit"
                    loading={busy}
                    disabled={!commentBody.trim()}
                  >
                    Post comment
                  </Button>
                </form>
              )}
            </PagePanel>

            <PagePanel title="Project Activity History">
              {project.activities.length === 0 ? (
                <p className="text-xs text-[var(--nbos-ink-muted)]">
                  No project events recorded yet.
                </p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {project.activities.map((a) => (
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
        )}
      </div>

      {/* Edit Project Dialog */}
      <Dialog
        open={editProjectOpen}
        onClose={() => setEditProjectOpen(false)}
        size="lg"
        title="Edit Project"
      >
        <form onSubmit={(e) => void handleSaveProject(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Project Name" htmlFor="ep-name" required>
              <Input
                id="ep-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Priority" htmlFor="ep-prio">
              <Select
                id="ep-prio"
                value={editPriority}
                onChange={(e) => setEditPriority(e.target.value)}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </FormField>
            {data.members.length > 0 && (
              <FormField label="Project Owner" htmlFor="ep-owner">
                <Select
                  id="ep-owner"
                  value={editOwnerId}
                  onChange={(e) => setEditOwnerId(e.target.value)}
                >
                  {data.members.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.full_name}
                    </option>
                  ))}
                </Select>
              </FormField>
            )}
            {data.customers.length > 0 && (
              <FormField label="Customer" htmlFor="ep-cust">
                <Select
                  id="ep-cust"
                  value={editCustomerId}
                  onChange={(e) => setEditCustomerId(e.target.value)}
                >
                  <option value="">None</option>
                  {data.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            )}
            {data.sales.length > 0 && (
              <FormField label="ERP Sale Order" htmlFor="ep-sale">
                <Select
                  id="ep-sale"
                  value={editSaleId}
                  onChange={(e) => setEditSaleId(e.target.value)}
                >
                  <option value="">None</option>
                  {data.sales.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.reference_number} · {s.customer_name}
                    </option>
                  ))}
                </Select>
              </FormField>
            )}
            <FormField label="Start Date" htmlFor="ep-start">
              <Input
                id="ep-start"
                type="date"
                value={editStart}
                onChange={(e) => setEditStart(e.target.value)}
              />
            </FormField>
            <FormField label="Target End Date" htmlFor="ep-end">
              <Input
                id="ep-end"
                type="date"
                value={editEnd}
                onChange={(e) => setEditEnd(e.target.value)}
              />
            </FormField>
          </div>
          <FormField label="Description" htmlFor="ep-desc">
            <Textarea
              id="ep-desc"
              rows={3}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
            />
          </FormField>
          <ValidationMessage message={mutationError ?? undefined} />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setEditProjectOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Save changes
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Add Task Dialog */}
      <Dialog
        open={taskModal}
        onClose={() => setTaskModal(false)}
        title="Add Task to Project"
      >
        <form onSubmit={(e) => void handleCreateTask(e)} className="space-y-4">
          <FormField label="Task Title" htmlFor="pt-title" required>
            <Input
              id="pt-title"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              required
              minLength={2}
              placeholder="Configure customer SSO"
            />
          </FormField>
          <FormField label="Description" htmlFor="pt-desc">
            <Textarea
              id="pt-desc"
              rows={2}
              value={taskDesc}
              onChange={(e) => setTaskDesc(e.target.value)}
            />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Priority" htmlFor="pt-prio">
              <Select
                id="pt-prio"
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value)}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </FormField>
            <FormField label="Estimated Hours" htmlFor="pt-hours">
              <Input
                id="pt-hours"
                type="number"
                min="0"
                step="0.25"
                value={taskHours}
                onChange={(e) => setTaskHours(e.target.value)}
                placeholder="4.0"
              />
            </FormField>
            <FormField label="Start Date" htmlFor="pt-start">
              <Input
                id="pt-start"
                type="date"
                value={taskStart}
                onChange={(e) => setTaskStart(e.target.value)}
              />
            </FormField>
            <FormField label="Due Date" htmlFor="pt-due">
              <Input
                id="pt-due"
                type="date"
                value={taskDue}
                onChange={(e) => setTaskDue(e.target.value)}
              />
            </FormField>
            {data.members.length > 0 && (
              <FormField label="Assignee" htmlFor="pt-assignee">
                <Select
                  id="pt-assignee"
                  value={taskAssignee}
                  onChange={(e) => setTaskAssignee(e.target.value)}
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
            {project.milestones.length > 0 && (
              <FormField label="Milestone" htmlFor="pt-ms">
                <Select
                  id="pt-ms"
                  value={taskMilestone}
                  onChange={(e) => setTaskMilestone(e.target.value)}
                >
                  <option value="">None</option>
                  {project.milestones.map((ms) => (
                    <option key={ms.id} value={ms.id}>
                      {ms.title}
                    </option>
                  ))}
                </Select>
              </FormField>
            )}
          </div>
          <ValidationMessage message={mutationError ?? undefined} />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setTaskModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Create task
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Milestone Create/Edit Dialog */}
      <Dialog
        open={milestoneModal}
        onClose={() => setMilestoneModal(false)}
        title={editingMilestone ? "Edit Milestone" : "Create Milestone"}
      >
        <form onSubmit={(e) => void handleSaveMilestone(e)} className="space-y-4">
          <FormField label="Milestone Title" htmlFor="ms-title" required>
            <Input
              id="ms-title"
              value={msTitle}
              onChange={(e) => setMsTitle(e.target.value)}
              required
              minLength={2}
              placeholder="Production Go-Live"
            />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Target Due Date" htmlFor="ms-due">
              <Input
                id="ms-due"
                type="date"
                value={msDue}
                onChange={(e) => setMsDue(e.target.value)}
              />
            </FormField>
            {data.members.length > 0 && (
              <FormField label="Milestone Owner" htmlFor="ms-owner">
                <Select
                  id="ms-owner"
                  value={msOwnerId}
                  onChange={(e) => setMsOwnerId(e.target.value)}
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
          </div>
          <FormField label="Description" htmlFor="ms-desc">
            <Textarea
              id="ms-desc"
              rows={2}
              value={msDesc}
              onChange={(e) => setMsDesc(e.target.value)}
            />
          </FormField>
          <ValidationMessage message={mutationError ?? undefined} />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setMilestoneModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              {editingMilestone ? "Update milestone" : "Create milestone"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Add Member Dialog */}
      <Dialog
        open={memberModal}
        onClose={() => setMemberModal(false)}
        title="Add Project Member"
      >
        <form onSubmit={(e) => void handleAddMember(e)} className="space-y-4">
          <FormField label="Organization Member" htmlFor="pm-user" required>
            <Select
              id="pm-user"
              value={newMemberUserId}
              onChange={(e) => setNewMemberUserId(e.target.value)}
              required
            >
              <option value="">Select member...</option>
              {data.members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.full_name} ({m.email})
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Project Role" htmlFor="pm-role">
            <Select
              id="pm-role"
              value={newMemberRole}
              onChange={(e) => setNewMemberRole(e.target.value)}
            >
              <option value="lead">Lead</option>
              <option value="contributor">Contributor</option>
              <option value="viewer">Viewer (Read-only)</option>
            </Select>
          </FormField>
          <ValidationMessage message={mutationError ?? undefined} />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setMemberModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Add member
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmationDialog
        open={deleteProjectOpen}
        onClose={() => setDeleteProjectOpen(false)}
        onConfirm={handleDeleteProject}
        loading={busy}
        tone="danger"
        title="Delete Project"
        description={`Delete "${project.code} — ${project.name}"? Linked tasks will remain in Tasks as standalone items.`}
        confirmLabel="Delete project"
      />

      <ConfirmationDialog
        open={Boolean(deleteMsTarget)}
        onClose={() => setDeleteMsTarget(null)}
        onConfirm={handleDeleteMilestone}
        loading={busy}
        tone="danger"
        title="Delete Milestone"
        description={`Delete milestone "${deleteMsTarget?.title ?? ""}"? Linked tasks will be detached cleanly.`}
        confirmLabel="Delete milestone"
      />
    </AppShell>
  );
}
