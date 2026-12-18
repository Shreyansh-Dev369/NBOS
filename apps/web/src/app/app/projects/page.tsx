"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FolderKanban,
  Layers,
  Plus,
  Users,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import { useUserPreferences } from "@/lib/preferences-context";
import {
  PRIORITIES,
  PROJECT_STATUSES,
  VALID_PROJECT_TRANSITIONS,
  formatEnumLabel,
  formatOrgDisplayDate,
} from "@/lib/project-task-utils";
import type {
  ERPCustomerRead,
  ERPSaleRead,
  MemberRead,
  OrganizationRead,
  PaginatedResponse,
  ProjectOverviewSummary,
  ProjectRead,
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
import { ProgressBar } from "@/components/ui/progress";
import { SearchField } from "@/components/ui/search-field";
import { SectionTabs } from "@/components/ui/section-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";
import { useToast } from "@/components/ui/toast";
import {
  ModuleAccessGuard,
  formatDisplayDateTime,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";

type PortfolioTab = "portfolio" | "insights" | "board";
const PAGE_SIZE = 20;

interface ProjectsPagePayload {
  org: OrganizationRead | null;
  projects: PaginatedResponse<ProjectRead>;
  summary: ProjectOverviewSummary | null;
  members: MemberRead[];
  customers: ERPCustomerRead[];
  sales: ERPSaleRead[];
}

export default function ProjectsPage() {
  return (
    <ModuleAccessGuard
      moduleCode="projects"
      moduleName="Projects"
      permission="projects.read"
      loadingLabel="Loading projects workspace..."
    >
      <ProjectsWorkspaceInner />
    </ModuleAccessGuard>
  );
}

function ProjectsWorkspaceInner() {
  const { activeOrgId, hasPermission, isModuleEnabled } = useAuth();
  const { prefs } = useUserPreferences();
  const toast = useToast();
  const orgId = activeOrgId ?? "";

  const canWrite = hasPermission("projects.write");
  const canReadMembers = hasPermission("members.read");
  const canReadErp =
    isModuleEnabled("erp_core") && hasPermission("erp_core.read");

  const [tab, setTab] = useState<PortfolioTab>("portfolio");
  const [page, setPage] = useState(1);

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("");
  const [memberFilter, setMemberFilter] = useState("");
  const [customerFilter, setCustomerFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [myOnly, setMyOnly] = useState(false);
  const [delayedOnly, setDelayedOnly] = useState(false);
  const [sortBy, setSortBy] = useState("updated_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  // Create Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [statusVal, setStatusVal] = useState("active");
  const [priorityVal, setPriorityVal] = useState("medium");
  const [ownerUserId, setOwnerUserId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [erpSaleId, setErpSaleId] = useState("");
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [startDate, setStartDate] = useState("");
  const [targetEndDate, setTargetEndDate] = useState("");
  const [movingProjectId, setMovingProjectId] = useState<string | null>(null);

  const offset = (page - 1) * PAGE_SIZE;

  const { data, loading, error, reload } = useAsyncResource<ProjectsPagePayload>(
    async () => {
      const listQs = new URLSearchParams();
      listQs.set("limit", String(PAGE_SIZE));
      listQs.set("offset", String(offset));
      listQs.set("sort_by", sortBy);
      listQs.set("sort_dir", sortDir);
      if (statusFilter) listQs.set("status", statusFilter);
      if (priorityFilter) listQs.set("priority", priorityFilter);
      if (ownerFilter) listQs.set("owner_user_id", ownerFilter);
      if (memberFilter) listQs.set("member_user_id", memberFilter);
      if (customerFilter) listQs.set("customer_id", customerFilter);
      if (dateFrom) listQs.set("date_from", dateFrom);
      if (dateTo) listQs.set("date_to", dateTo);
      if (myOnly) listQs.set("my_only", "true");
      if (delayedOnly) listQs.set("delayed_only", "true");
      if (search.trim()) listQs.set("search", search.trim());

      const sumQs = new URLSearchParams();
      if (priorityFilter) sumQs.set("priority", priorityFilter);
      if (ownerFilter) sumQs.set("owner_user_id", ownerFilter);
      if (memberFilter) sumQs.set("member_user_id", memberFilter);
      if (customerFilter) sumQs.set("customer_id", customerFilter);
      if (dateFrom) sumQs.set("date_from", dateFrom);
      if (dateTo) sumQs.set("date_to", dateTo);

      const [org, projects, summary, membersPage, customersPage, salesPage] =
        await Promise.all([
          apiFetch<OrganizationRead>(`/api/v1/organizations/${orgId}`).catch(
            () => null
          ),
          apiFetch<PaginatedResponse<ProjectRead>>(
            `/api/v1/organizations/${orgId}/projects?${listQs.toString()}`
          ),
          apiFetch<ProjectOverviewSummary>(
            `/api/v1/organizations/${orgId}/projects/summary${sumQs.toString() ? `?${sumQs.toString()}` : ""}`
          ).catch(() => null),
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
        projects,
        summary,
        members: Array.isArray(membersPage)
          ? membersPage
          : (membersPage?.items ?? []),
        customers: customersPage?.items ?? [],
        sales: salesPage?.items ?? [],
      };
    },
    {
      org: null,
      projects: { items: [], total: 0, limit: PAGE_SIZE, offset: 0 },
      summary: null,
      members: [],
      customers: [],
      sales: [],
    },
    Boolean(orgId),
    [
      orgId,
      offset,
      sortBy,
      sortDir,
      statusFilter,
      priorityFilter,
      ownerFilter,
      memberFilter,
      customerFilter,
      dateFrom,
      dateTo,
      myOnly,
      delayedOnly,
      search,
      canReadMembers,
      canReadErp,
    ]
  );

  const orgTz = data.org?.timezone ?? "UTC";
  const projects = data.projects.items;
  const totalProjects = data.summary?.total_projects ?? data.projects.total;
  const activeCount =
    data.summary?.active_projects ??
    projects.filter((p) => p.status === "active").length;
  const completedCount =
    data.summary?.completed_projects ??
    projects.filter((p) => p.status === "completed").length;
  const onHoldCount =
    data.summary?.on_hold_projects ??
    projects.filter((p) => p.status === "on_hold").length;
  const delayedCount =
    data.summary?.delayed_projects_count ??
    projects.filter((p) => p.is_delayed).length;
  const avgProgress =
    data.summary?.average_progress_percent ??
    (projects.length
      ? Math.round(
          projects.reduce((acc, p) => acc + p.progress_percent, 0) /
            projects.length
        )
      : 0);

  const resetFilters = () => {
    setSearch("");
    setStatusFilter("");
    setPriorityFilter("");
    setOwnerFilter("");
    setMemberFilter("");
    setCustomerFilter("");
    setDateFrom("");
    setDateTo("");
    setMyOnly(false);
    setDelayedOnly(false);
    setSortBy("updated_at");
    setSortDir("desc");
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    search.trim() ||
      statusFilter ||
      priorityFilter ||
      ownerFilter ||
      memberFilter ||
      customerFilter ||
      dateFrom ||
      dateTo ||
      myOnly ||
      delayedOnly
  );

  const handleCreateProject = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/projects`, {
        method: "POST",
        body: JSON.stringify({
          code: code.trim() || null,
          name: name.trim(),
          description: description.trim(),
          status: statusVal,
          priority: priorityVal,
          owner_user_id: ownerUserId || null,
          customer_id: customerId || null,
          erp_sale_id: erpSaleId || null,
          member_user_ids: selectedMembers,
          start_date: startDate || null,
          target_end_date: targetEndDate || null,
        }),
      });
      setCreateOpen(false);
      setCode("");
      setName("");
      setDescription("");
      setStatusVal("active");
      setPriorityVal("medium");
      setOwnerUserId("");
      setCustomerId("");
      setErpSaleId("");
      setSelectedMembers([]);
      setStartDate("");
      setTargetEndDate("");
      toast.success("Project created", "Delivery workspace initialized.");
      emitWorkspaceMutated();
      reload();
    } catch (err) {
      setFormError(
        err instanceof ApiClientError
          ? err.message
          : "Could not create project."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const transitionProject = async (projectId: string, nextStatus: string) => {
    setMovingProjectId(projectId);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/projects/${projectId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      toast.success(
        "Project status updated",
        `Moved to ${formatEnumLabel(nextStatus)}`
      );
      emitWorkspaceMutated();
      reload();
    } catch (err) {
      toast.error(
        "Transition rejected",
        err instanceof ApiClientError
          ? err.message
          : "Could not update project status."
      );
    } finally {
      setMovingProjectId(null);
    }
  };

  const projectColumns: TableColumn<ProjectRead>[] = [
    {
      key: "name",
      header: "Project & Account",
      render: (p) => (
        <div className="min-w-[200px] space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="nbos-mono text-[11px] font-semibold text-[var(--nbos-ink-muted)]">
              {p.code}
            </span>
            <Link
              href={`/app/projects/${p.id}`}
              className="nbos-focusable font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
            >
              {p.name}
            </Link>
            {p.is_delayed && <Badge tone="danger">delayed</Badge>}
          </div>
          <p className="truncate text-[11px] text-[var(--nbos-ink-muted)]">
            {p.customer_name || "Internal project"}
            {p.erp_sale_reference ? ` · Sale ${p.erp_sale_reference}` : ""}
            {p.source_deal_title ? ` · Deal: ${p.source_deal_title}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status & Priority",
      render: (p) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={getStatusBadgeTone(p.status)}>
            {formatEnumLabel(p.status)}
          </Badge>
          <Badge tone={getStatusBadgeTone(p.priority ?? "medium")}>
            {p.priority ?? "medium"}
          </Badge>
        </div>
      ),
    },
    {
      key: "owner",
      header: "Owner & Team",
      render: (p) => (
        <div className="text-xs">
          <p className="font-medium text-[var(--nbos-ink-primary)]">
            {p.owner_name || "Unassigned"}
          </p>
          <p className="text-[11px] text-[var(--nbos-ink-muted)]">
            {p.member_count ?? 0} {(p.member_count ?? 0) === 1 ? "member" : "members"}
          </p>
        </div>
      ),
    },
    {
      key: "progress",
      header: "Derived Progress",
      render: (p) => (
        <div className="min-w-[155px] space-y-1">
          <ProgressBar
            value={p.progress_percent}
            showValue
            size="sm"
            tone={p.overdue_tasks > 0 ? "warning" : "accent"}
          />
          <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {p.completed_tasks}/{p.total_tasks} tasks · {p.overdue_tasks} overdue task
            {p.overdue_tasks === 1 ? "" : "s"}
          </p>
        </div>
      ),
    },
    {
      key: "dates",
      header: "Target End",
      render: (p) => (
        <div className="nbos-mono text-[11px] text-[var(--nbos-ink-secondary)]">
          <p>{p.target_end_date ? formatOrgDisplayDate(p.target_end_date, prefs.dateFormat, orgTz) : "No target date"}</p>
          <p className="text-[var(--nbos-ink-muted)]">
            {p.completed_milestones}/{p.total_milestones} milestones
          </p>
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (p) => (
        <Link href={`/app/projects/${p.id}`}>
          <Button size="sm" variant="secondary">
            Open
          </Button>
        </Link>
      ),
    },
  ];

  return (
    <AppShell
      title="Projects"
      subtitle="Operational project delivery, milestones, team assignments, and task-derived progress."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New project
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <TintedMetricCard
            label="Active Projects"
            value={activeCount}
            sublabel={`${totalProjects} total visible`}
            tint="ice"
            icon={<FolderKanban className="h-4 w-4" aria-hidden="true" />}
          />
          <TintedMetricCard
            label="Delayed Projects"
            value={delayedCount}
            sublabel={`${data.summary?.overdue_tasks_count ?? 0} overdue tasks`}
            tint={delayedCount > 0 ? "sand" : "sage"}
            icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
          />
          <TintedMetricCard
            label="On Hold & Planned"
            value={(data.summary?.planned_projects ?? 0) + onHoldCount}
            sublabel={`${data.summary?.planned_projects ?? 0} planned · ${onHoldCount} on hold`}
            tint="slate"
            icon={<Layers className="h-4 w-4" aria-hidden="true" />}
          />
          <TintedMetricCard
            label="Completed"
            value={completedCount}
            sublabel={`${data.summary?.upcoming_deadlines_count ?? 0} upcoming deadlines (14d)`}
            tint="sage"
            icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
          />
          <TintedMetricCard
            label="Avg Derived Progress"
            value={`${avgProgress}%`}
            sublabel={`${data.summary?.my_projects_count ?? projects.length} in my portfolio`}
            tint="neutral"
            icon={<Users className="h-4 w-4" aria-hidden="true" />}
          />
        </div>

        <SectionTabs
          ariaLabel="Project workspace sections"
          value={tab}
          onChange={setTab}
          tabs={[
            { code: "portfolio", label: "Project List", count: data.projects.total },
            { code: "insights", label: "Overview & Deadlines" },
            { code: "board", label: "Lifecycle Board" },
          ]}
        />

        <PagePanel
          title="Filter Projects"
          subtitle="Filter by lifecycle status, priority, owner, team member, customer, or date range."
          action={
            hasActiveFilters ? (
              <Button size="sm" variant="ghost" onClick={resetFilters}>
                Clear filters
              </Button>
            ) : undefined
          }
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <SearchField
                aria-label="Search projects"
                placeholder="Search by code, name, or description..."
                value={search}
                onChange={(val) => {
                  setSearch(val);
                  setPage(1);
                }}
                className="min-w-[260px] flex-1 basis-[260px]"
              />
              <Select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 !w-auto min-w-[135px]"
              >
                <option value="">All statuses</option>
                {PROJECT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {formatEnumLabel(s)}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Filter by priority"
                value={priorityFilter}
                onChange={(e) => {
                  setPriorityFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 !w-auto min-w-[135px]"
              >
                <option value="">All priorities</option>
                {PRIORITIES.map((pr) => (
                  <option key={pr} value={pr}>
                    {pr} priority
                  </option>
                ))}
              </Select>
              {data.members.length > 0 && (
                <>
                  <Select
                    aria-label="Filter by owner"
                    value={ownerFilter}
                    onChange={(e) => {
                      setOwnerFilter(e.target.value);
                      setPage(1);
                    }}
                    className="h-9 !w-auto min-w-[150px]"
                  >
                    <option value="">Any owner</option>
                    {data.members.map((m) => (
                      <option key={m.user_id} value={m.user_id}>
                        Owner: {m.full_name}
                      </option>
                    ))}
                  </Select>
                  <Select
                    aria-label="Filter by team member"
                    value={memberFilter}
                    onChange={(e) => {
                      setMemberFilter(e.target.value);
                      setPage(1);
                    }}
                    className="h-9 !w-auto min-w-[150px]"
                  >
                    <option value="">Any member</option>
                    {data.members.map((m) => (
                      <option key={m.user_id} value={m.user_id}>
                        Member: {m.full_name}
                      </option>
                    ))}
                  </Select>
                </>
              )}
              {data.customers.length > 0 && (
                <Select
                  aria-label="Filter by customer"
                  value={customerFilter}
                  onChange={(e) => {
                    setCustomerFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 !w-auto min-w-[160px]"
                >
                  <option value="">All customers</option>
                  {data.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  aria-label="Filter start date"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 !w-auto"
                />
                <span className="text-xs text-[var(--nbos-ink-muted)]">to</span>
                <Input
                  aria-label="Filter end date"
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 !w-auto"
                />
                <Button
                  size="sm"
                  variant={myOnly ? "primary" : "secondary"}
                  onClick={() => {
                    setMyOnly((prev) => !prev);
                    setPage(1);
                  }}
                >
                  My projects
                </Button>
                <Button
                  size="sm"
                  variant={delayedOnly ? "danger" : "secondary"}
                  onClick={() => {
                    setDelayedOnly((prev) => !prev);
                    setPage(1);
                  }}
                >
                  Delayed only
                </Button>
              </div>
              <div className="flex items-center gap-2">
                <Select
                  aria-label="Sort projects"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="h-9 !w-auto min-w-[140px]"
                >
                  <option value="updated_at">Recently updated</option>
                  <option value="created_at">Newest created</option>
                  <option value="priority">Priority</option>
                  <option value="target_end_date">Target end date</option>
                  <option value="name">Project name</option>
                </Select>
                <Select
                  aria-label="Sort direction"
                  value={sortDir}
                  onChange={(e) =>
                    setSortDir(e.target.value as "asc" | "desc")
                  }
                  className="h-9 !w-auto min-w-[100px]"
                >
                  <option value="desc">Desc</option>
                  <option value="asc">Asc</option>
                </Select>
              </div>
            </div>
          </div>
        </PagePanel>

        {loading ? (
          <LoadingState label="Loading project portfolio..." />
        ) : error ? (
          <ErrorState
            title="Could not load projects"
            message={error}
            onRetry={reload}
          />
        ) : tab === "portfolio" ? (
          projects.length === 0 ? (
            <EmptyState
              title="No matching projects"
              description={
                hasActiveFilters
                  ? "No projects matched your active filters."
                  : "Create a project to organize deliverables, team assignments, and milestones."
              }
              action={
                hasActiveFilters ? (
                  <Button variant="secondary" onClick={resetFilters}>
                    Reset filters
                  </Button>
                ) : canWrite ? (
                  <Button onClick={() => setCreateOpen(true)}>
                    Create first project
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <PagePanel
              title="Projects Directory"
              subtitle="Progress is automatically computed from non-cancelled tasks (or milestones when no tasks exist)."
            >
              <DataTable
                rows={projects}
                columns={projectColumns}
                rowKey={(p) => p.id}
                emptyTitle="No projects found"
                emptyDescription="Try changing filters."
              />
              <Pagination
                page={page}
                totalPages={Math.max(
                  1,
                  Math.ceil(data.projects.total / PAGE_SIZE)
                )}
                totalItems={data.projects.total}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
              />
            </PagePanel>
          )
        ) : tab === "insights" ? (
          <div className="grid gap-5 lg:grid-cols-2">
            <PagePanel
              title="Projects Requiring Attention"
              subtitle="Delayed targets, overdue tasks, overdue milestones, or urgent engagements."
            >
              {!data.summary || data.summary.attention_projects.length === 0 ? (
                <p className="text-xs text-[var(--nbos-ink-muted)]">
                  All active projects are on schedule.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--nbos-border-subtle)]">
                  {data.summary.attention_projects.map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/app/projects/${p.id}`}
                          className="block truncate font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                        >
                          {p.code} — {p.name}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-[var(--nbos-ink-muted)]">
                          {p.progress_percent}% progress · {p.overdue_tasks} overdue tasks · {p.overdue_milestones ?? 0} overdue milestones
                        </p>
                      </div>
                      <Badge tone={getStatusBadgeTone(p.priority ?? "medium")}>
                        {p.priority ?? "medium"}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </PagePanel>

            <PagePanel
              title="Upcoming & Overdue Milestones"
              subtitle="Open project checkpoints sorted by due date."
            >
              {!data.summary || data.summary.upcoming_milestones.length === 0 ? (
                <p className="text-xs text-[var(--nbos-ink-muted)]">
                  No open milestones scheduled.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--nbos-border-subtle)]">
                  {data.summary.upcoming_milestones.map((m) => (
                    <li
                      key={m.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/app/projects/${m.project_id}?tab=milestones`}
                          className="block truncate font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                        >
                          {m.title}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-[var(--nbos-ink-muted)]">
                          {m.project_code} — {m.project_name}
                          {m.owner_name ? ` · Owner: ${m.owner_name}` : ""}
                        </p>
                      </div>
                      <Badge tone={m.is_overdue ? "danger" : "info"}>
                        {m.due_date
                          ? formatOrgDisplayDate(m.due_date, prefs.dateFormat, orgTz)
                          : "No date"}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </PagePanel>

            <PagePanel
              title="Recent Project Activity"
              subtitle="Latest lifecycle changes, assignments, and milestone updates."
              className="lg:col-span-2"
            >
              {!data.summary || data.summary.recent_activities.length === 0 ? (
                <p className="text-xs text-[var(--nbos-ink-muted)]">
                  No recent project activity recorded yet.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--nbos-border-subtle)]">
                  {data.summary.recent_activities.map((a) => (
                    <li
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                    >
                      <Link
                        href={`/app/projects/${a.project_id}`}
                        className="font-medium text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                      >
                        {a.summary}
                      </Link>
                      <span className="text-[11px] text-[var(--nbos-ink-muted)]">
                        {a.actor_name} · {formatDisplayDateTime(a.created_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </PagePanel>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            {(
              [
                "planned",
                "active",
                "on_hold",
                "completed",
                "cancelled",
              ] as const
            ).map((colStatus) => {
              const colItems = projects.filter((p) => p.status === colStatus);
              return (
                <PagePanel
                  key={colStatus}
                  title={`${formatEnumLabel(colStatus)} (${colItems.length})`}
                >
                  {colItems.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[var(--nbos-ink-muted)]">
                      No projects
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {colItems.map((p) => {
                        const allowedNext =
                          VALID_PROJECT_TRANSITIONS[p.status] ?? [];
                        return (
                          <div
                            key={p.id}
                            className="space-y-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)]/60 p-3 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <Link
                                href={`/app/projects/${p.id}`}
                                className="font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                              >
                                {p.code} — {p.name}
                              </Link>
                              <Badge
                                tone={getStatusBadgeTone(p.priority ?? "medium")}
                              >
                                {p.priority ?? "medium"}
                              </Badge>
                            </div>
                            <ProgressBar
                              value={p.progress_percent}
                              size="sm"
                              showValue
                              label={`${p.name} progress`}
                            />
                            {canWrite && allowedNext.length > 0 && (
                              <Select
                                aria-label={`Move ${p.name} status`}
                                value={p.status}
                                disabled={movingProjectId === p.id}
                                onChange={(e) => {
                                  if (e.target.value !== p.status) {
                                    void transitionProject(p.id, e.target.value);
                                  }
                                }}
                                className="h-8 text-[11px]"
                              >
                                <option value={p.status}>
                                  {formatEnumLabel(p.status)}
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
                      })}
                    </div>
                  )}
                </PagePanel>
              );
            })}
          </div>
        )}
      </div>

      <Dialog
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setFormError(null);
        }}
        size="lg"
        title="Create Project"
        description="Plan work, assign organization members, and track derived completion progress."
      >
        <form onSubmit={(e) => void handleCreateProject(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Project Name" htmlFor="prj-name" required>
              <Input
                id="prj-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={2}
                placeholder="Customer Onboarding Q2"
              />
            </FormField>
            <FormField
              label="Project Code"
              htmlFor="prj-code"
              hint="Leave empty to auto-generate (e.g. PRJ-A1B2C3)."
            >
              <Input
                id="prj-code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="PRJ-2026"
              />
            </FormField>
            <FormField label="Lifecycle Status" htmlFor="prj-status">
              <Select
                id="prj-status"
                value={statusVal}
                onChange={(e) => setStatusVal(e.target.value)}
              >
                <option value="planned">Planned</option>
                <option value="active">Active</option>
                <option value="on_hold">On Hold</option>
              </Select>
            </FormField>
            <FormField label="Priority" htmlFor="prj-priority">
              <Select
                id="prj-priority"
                value={priorityVal}
                onChange={(e) => setPriorityVal(e.target.value)}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </FormField>
            {data.members.length > 0 && (
              <FormField label="Project Owner" htmlFor="prj-owner">
                <Select
                  id="prj-owner"
                  value={ownerUserId}
                  onChange={(e) => setOwnerUserId(e.target.value)}
                >
                  <option value="">Assign to me</option>
                  {data.members.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.full_name} ({m.role_name})
                    </option>
                  ))}
                </Select>
              </FormField>
            )}
            {data.customers.length > 0 && (
              <FormField label="Customer (Optional)" htmlFor="prj-customer">
                <Select
                  id="prj-customer"
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                >
                  <option value="">Internal / No customer</option>
                  {data.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            )}
            {data.sales.length > 0 && (
              <FormField label="ERP Sale Order (Optional)" htmlFor="prj-sale">
                <Select
                  id="prj-sale"
                  value={erpSaleId}
                  onChange={(e) => setErpSaleId(e.target.value)}
                >
                  <option value="">No linked sale</option>
                  {data.sales.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.reference_number} · {s.customer_name}
                    </option>
                  ))}
                </Select>
              </FormField>
            )}
            <FormField label="Start Date" htmlFor="prj-start">
              <Input
                id="prj-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </FormField>
            <FormField label="Target End Date" htmlFor="prj-end">
              <Input
                id="prj-end"
                type="date"
                value={targetEndDate}
                onChange={(e) => setTargetEndDate(e.target.value)}
              />
            </FormField>
          </div>

          {data.members.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--nbos-ink-secondary)]">
                Initial Team Members (Contributors)
              </p>
              <div className="flex max-h-28 flex-wrap gap-2 overflow-y-auto rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-2.5">
                {data.members.map((m) => {
                  const checked = selectedMembers.includes(m.user_id);
                  return (
                    <label
                      key={m.user_id}
                      className="inline-flex items-center gap-1.5 rounded-[var(--nbos-radius-xs)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] px-2.5 py-1 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedMembers((prev) =>
                            checked
                              ? prev.filter((id) => id !== m.user_id)
                              : [...prev, m.user_id]
                          )
                        }
                        className="accent-[var(--nbos-accent)]"
                      />
                      <span>{m.full_name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <FormField label="Description" htmlFor="prj-desc">
            <Textarea
              id="prj-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Deliverables, scope boundaries, and success criteria..."
            />
          </FormField>
          <ValidationMessage message={formError ?? undefined} />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Create project
            </Button>
          </div>
        </form>
      </Dialog>
    </AppShell>
  );
}
