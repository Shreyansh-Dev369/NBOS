"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Plus, Search } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Select, Textarea } from "@/components/ui/form-field";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  ERPCustomerRead,
  MemberRead,
  PaginatedResponse,
  ProjectRead,
} from "@/lib/types";

interface ProjectsBundle {
  projects: ProjectRead[];
  total: number;
  members: MemberRead[];
  customers: ERPCustomerRead[];
}

const INITIAL_BUNDLE: ProjectsBundle = {
  projects: [],
  total: 0,
  members: [],
  customers: [],
};

function statusTone(
  status: string
): "neutral" | "accent" | "success" | "warning" | "danger" {
  switch (status) {
    case "completed":
      return "success";
    case "active":
      return "accent";
    case "on_hold":
      return "warning";
    case "archived":
      return "neutral";
    default:
      return "neutral";
  }
}

export default function ProjectsPage() {
  const { activeMembership, hasPermission, isModuleEnabled } = useAuth();
  const orgId = activeMembership?.organization_id;

  const canWrite = hasPermission("projects.write");
  const canReadMembers = hasPermission("members.read");
  const canReadCustomers =
    isModuleEnabled("erp_core") && hasPermission("erp_core.read");

  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [statusVal, setStatusVal] = useState("active");
  const [ownerUserId, setOwnerUserId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [targetEndDate, setTargetEndDate] = useState("");

  const { data, loading, error, reload } = useAsyncResource<ProjectsBundle>(
    async () => {
      const qs = new URLSearchParams({ limit: "100" });
      if (statusFilter) qs.set("status", statusFilter);
      if (search.trim()) qs.set("search", search.trim());

      const projResp = await apiFetch<PaginatedResponse<ProjectRead>>(
        `/api/v1/organizations/${orgId}/projects?${qs.toString()}`
      );
      const membersPromise = canReadMembers
        ? apiFetch<MemberRead[]>(`/api/v1/organizations/${orgId}/members`)
        : Promise.resolve<MemberRead[]>([]);
      const customersPromise = canReadCustomers
        ? apiFetch<PaginatedResponse<ERPCustomerRead>>(
            `/api/v1/organizations/${orgId}/erp/customers?limit=100`
          ).then((res) => res.items)
        : Promise.resolve<ERPCustomerRead[]>([]);

      const [members, customers] = await Promise.all([
        membersPromise,
        customersPromise,
      ]);
      return {
        projects: projResp.items,
        total: projResp.total,
        members,
        customers,
      };
    },
    INITIAL_BUNDLE,
    Boolean(orgId),
    [orgId, statusFilter, search, canReadMembers, canReadCustomers]
  );

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/projects`, {
        method: "POST",
        body: JSON.stringify({
          code: code.trim() || null,
          name: name.trim(),
          description: description.trim(),
          status: statusVal,
          owner_user_id: ownerUserId || null,
          customer_id: customerId || null,
          start_date: startDate || null,
          target_end_date: targetEndDate || null,
        }),
      });
      setCode("");
      setName("");
      setDescription("");
      setStatusVal("active");
      setOwnerUserId("");
      setCustomerId("");
      setStartDate("");
      setTargetEndDate("");
      setCreateOpen(false);
      await reload();
    } catch (err) {
      setFormError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to create project."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const columns: TableColumn<ProjectRead>[] = [
    {
      key: "code",
      header: "Code",
      render: (row) => (
        <span className="font-mono text-xs text-[var(--nbos-ink-secondary)]">
          {row.code}
        </span>
      ),
    },
    {
      key: "name",
      header: "Project",
      render: (row) => (
        <div>
          <Link
            href={`/app/projects/${row.id}`}
            className="font-medium text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
          >
            {row.name}
          </Link>
          <p className="text-xs text-[var(--nbos-ink-muted)]">
            {row.owner_name ? `Lead: ${row.owner_name}` : "Unassigned lead"}
            {row.customer_name ? ` · Customer: ${row.customer_name}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <Badge tone={statusTone(row.status)}>
          {row.status.replace("_", " ")}
        </Badge>
      ),
    },
    {
      key: "progress",
      header: "Derived Progress",
      render: (row) => (
        <div className="min-w-[170px]">
          <div className="flex items-center justify-between text-xs">
            <span className="font-mono font-medium text-[var(--nbos-ink-primary)]">
              {row.progress_percent}%
            </span>
            <span className="text-[var(--nbos-ink-muted)]">
              {row.completed_tasks}/{row.total_tasks} tasks ·{" "}
              {row.completed_milestones}/{row.total_milestones} ms
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--nbos-surface-2)]">
            <div
              className="h-full bg-[var(--nbos-accent)] transition-all"
              style={{ width: `${row.progress_percent}%` }}
            />
          </div>
          {row.overdue_tasks > 0 && (
            <p className="mt-1 text-[11px] font-medium text-[var(--nbos-danger)]">
              {row.overdue_tasks} overdue task
              {row.overdue_tasks > 1 ? "s" : ""}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "dates",
      header: "Schedule",
      render: (row) => (
        <span className="font-mono text-xs text-[var(--nbos-ink-secondary)]">
          {row.start_date ?? "—"} → {row.target_end_date ?? "—"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (row) => (
        <Link
          href={`/app/projects/${row.id}`}
          className="text-xs font-medium text-[var(--nbos-accent)] hover:underline"
        >
          Open workspace
        </Link>
      ),
    },
  ];

  const activeCount = data.projects.filter((p) => p.status === "active").length;
  const overdueTasksTotal = data.projects.reduce(
    (sum, p) => sum + p.overdue_tasks,
    0
  );

  return (
    <AppShell
      title="Projects"
      subtitle="Object-level workspace projects connected to Shared Tasks, milestones, and optional ERP customers."
      actions={
        canWrite ? (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New project
          </Button>
        ) : null
      }
    >
      {error ? (
        <ErrorState title="Could not load projects" message={error} onRetry={reload} />
      ) : null}

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--nbos-ink-muted)]">
            Visible Projects
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[var(--nbos-ink-primary)]">
            {data.total}
          </p>
        </div>
        <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--nbos-ink-muted)]">
            Active Execution
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[var(--nbos-accent)]">
            {activeCount}
          </p>
        </div>
        <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--nbos-ink-muted)]">
            Overdue Project Tasks
          </p>
          <p
            className={`mt-1 font-mono text-2xl font-semibold ${
              overdueTasksTotal > 0
                ? "text-[var(--nbos-danger)]"
                : "text-[var(--nbos-ink-primary)]"
            }`}
          >
            {overdueTasksTotal}
          </p>
        </div>
      </div>

      <div className="mb-4 flex flex-col gap-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--nbos-ink-muted)]" />
          <Input
            aria-label="Search projects"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by project code or title..."
            className="pl-9"
          />
        </div>
        <div className="w-full sm:w-48">
          <Select
            aria-label="Filter by project status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="planned">Planned</option>
            <option value="active">Active</option>
            <option value="on_hold">On Hold</option>
            <option value="completed">Completed</option>
            <option value="archived">Archived</option>
          </Select>
        </div>
      </div>

      {loading && data.projects.length === 0 ? (
        <LoadingState label="Loading authorized projects..." />
      ) : (
        <DataTable
          columns={columns}
          rows={data.projects}
          rowKey={(row) => row.id}
          loading={loading}
          emptyTitle="No accessible projects found"
          emptyDescription="Only projects you own, belong to, or oversee with project management access appear here."
          emptyAction={
            canWrite ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                Create first project
              </Button>
            ) : undefined
          }
        />
      )}

      <Dialog
        open={createOpen}
        title="Create project"
        description="Progress percentage is automatically derived from completed project tasks and milestones."
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && (
            <p
              role="alert"
              className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-danger)]/30 bg-[var(--nbos-danger-tint)] px-3 py-2 text-xs text-[var(--nbos-danger)]"
            >
              {formError}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Code" hint="Optional; auto-generated if omitted">
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="PRJ-101"
              />
            </FormField>
            <div className="sm:col-span-2">
              <FormField label="Project Name" required>
                <Input
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Q3 ERP Implementation"
                />
              </FormField>
            </div>
          </div>

          <FormField label="Description">
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Scope, deliverables, and key stakeholders..."
            />
          </FormField>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Status">
              <Select
                value={statusVal}
                onChange={(e) => setStatusVal(e.target.value)}
              >
                <option value="planned">Planned</option>
                <option value="active">Active</option>
                <option value="on_hold">On Hold</option>
              </Select>
            </FormField>
            {canReadMembers ? (
              <FormField label="Project Owner">
                <Select
                  value={ownerUserId}
                  onChange={(e) => setOwnerUserId(e.target.value)}
                >
                  <option value="">Current user (default)</option>
                  {data.members.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.full_name} ({m.role_name})
                    </option>
                  ))}
                </Select>
              </FormField>
            ) : null}
          </div>

          {canReadCustomers && data.customers.length > 0 ? (
            <FormField label="Linked Customer (ERP)">
              <Select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                <option value="">Internal / No customer link</option>
                {data.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.customer_code})
                  </option>
                ))}
              </Select>
            </FormField>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Start Date">
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </FormField>
            <FormField label="Target End Date">
              <Input
                type="date"
                value={targetEndDate}
                onChange={(e) => setTargetEndDate(e.target.value)}
              />
            </FormField>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Creating..." : "Create project"}
            </Button>
          </div>
        </form>
      </Dialog>
    </AppShell>
  );
}
