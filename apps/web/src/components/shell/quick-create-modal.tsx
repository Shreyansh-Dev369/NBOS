"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Select, Textarea } from "@/components/ui/form-field";
import { ErrorState } from "@/components/ui/state-view";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/lib/auth-context";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { formatLocalDateKey } from "@/components/dashboard/dashboard-utils";
import { orgDateInputToDueIso } from "@/lib/project-task-utils";
import type { OrganizationRead, PaginatedResponse, ProjectRead } from "@/lib/types";

export type QuickCreateKind = "task" | "lead" | "project" | "expense";

export const WORKSPACE_MUTATED_EVENT = "nbos-workspace-mutated";

export function emitWorkspaceMutated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(WORKSPACE_MUTATED_EVENT));
  }
}

const MODAL_META: Record<QuickCreateKind, { title: string; description: string }> = {
  task: {
    title: "Create Task",
    description: "Create a persistent workspace task immediately in Shared Tasks.",
  },
  lead: {
    title: "Add CRM Lead",
    description: "Capture a new commercial lead into the CRM pipeline.",
  },
  project: {
    title: "Create Project",
    description: "Initialize a new tracked project with derived task progress.",
  },
  expense: {
    title: "Record Finance Transaction",
    description: "Post a server-validated income or expense ledger entry.",
  },
};

export function QuickCreateModal({
  kind,
  organizationId,
  currency = "USD",
  defaultAssigneeUserId,
  onClose,
  onCreated,
}: {
  kind: QuickCreateKind | null;
  organizationId: string;
  currency?: string;
  defaultAssigneeUserId?: string;
  onClose: () => void;
  onCreated?: (kind: QuickCreateKind) => void;
}) {
  const { notify } = useToast();
  const { hasPermission, isModuleEnabled } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projects, setProjects] = useState<ProjectRead[]>([]);
  const [orgTimezone, setOrgTimezone] = useState<string>("UTC");
  const [orgCurrency, setOrgCurrency] = useState<string>(currency);

  const canReadProjects = isModuleEnabled("projects") && hasPermission("projects.read");

  useEffect(() => {
    if (!kind || !organizationId) return;
    let active = true;
    (async () => {
      const [orgData, projData] = await Promise.all([
        apiFetch<OrganizationRead>(`/api/v1/organizations/${organizationId}`).catch(() => null),
        kind === "task" && canReadProjects
          ? apiFetch<PaginatedResponse<ProjectRead>>(
              `/api/v1/organizations/${organizationId}/projects?limit=100`
            ).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (!active) return;
      if (orgData?.timezone) setOrgTimezone(orgData.timezone);
      if (orgData?.currency) setOrgCurrency(orgData.currency);
      setProjects(projData?.items ?? []);
    })();
    return () => {
      active = false;
    };
  }, [kind, organizationId, canReadProjects]);

  if (!kind) return null;
  const meta = MODAL_META[kind];

  const handleClose = () => {
    setError(null);
    onClose();
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setSubmitting(true);
    setError(null);
    try {
      if (kind === "task") {
        const dueDate = String(fd.get("due_date") || "").trim();
        const startDate = String(fd.get("start_date") || "").trim();
        const estHours = String(fd.get("estimated_hours") || "").trim();
        const projId = String(fd.get("project_id") || "").trim();
        const assignToMe = fd.get("assign_to_me") === "on";
        await apiFetch(`/api/v1/organizations/${organizationId}/tasks`, {
          method: "POST",
          body: JSON.stringify({
            title: String(fd.get("title") || "").trim(),
            description: String(fd.get("description") || "").trim(),
            priority: String(fd.get("priority") || "medium"),
            start_date: startDate || null,
            due_at: orgDateInputToDueIso(dueDate, orgTimezone),
            estimated_hours: estHours || null,
            project_id: projId || null,
            assignee_user_id:
              assignToMe && defaultAssigneeUserId ? defaultAssigneeUserId : null,
          }),
        });
        notify({ title: "Task created", tone: "success" });
      } else if (kind === "lead") {
        await apiFetch(`/api/v1/organizations/${organizationId}/crm/leads`, {
          method: "POST",
          body: JSON.stringify({
            full_name: String(fd.get("full_name") || "").trim(),
            email: String(fd.get("email") || "").trim(),
            company_name: String(fd.get("company_name") || "").trim(),
            source: String(fd.get("source") || "inbound"),
            status: "new",
          }),
        });
        notify({ title: "CRM lead added", tone: "success" });
      } else if (kind === "project") {
        const startDate = String(fd.get("start_date") || "").trim();
        const targetEnd = String(fd.get("target_end_date") || "").trim();
        await apiFetch(`/api/v1/organizations/${organizationId}/projects`, {
          method: "POST",
          body: JSON.stringify({
            name: String(fd.get("name") || "").trim(),
            description: String(fd.get("description") || "").trim(),
            status: String(fd.get("status") || "active"),
            priority: String(fd.get("priority") || "medium"),
            start_date: startDate || null,
            target_end_date: targetEnd || null,
          }),
        });
        notify({ title: "Project created", tone: "success" });
      } else if (kind === "expense") {
        await apiFetch(`/api/v1/organizations/${organizationId}/finance/transactions`, {
          method: "POST",
          body: JSON.stringify({
            kind: String(fd.get("tx_kind") || "expense"),
            amount: String(fd.get("amount") || "0.00").trim(),
            currency: orgCurrency,
            transaction_date: String(
              fd.get("transaction_date") || formatLocalDateKey(new Date())
            ),
            description: String(fd.get("description") || "").trim(),
          }),
        });
        notify({ title: "Finance transaction recorded", tone: "success" });
      }
      emitWorkspaceMutated();
      onCreated?.(kind);
      handleClose();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Unable to complete action."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={Boolean(kind)}
      title={meta.title}
      description={meta.description}
      onClose={handleClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && <ErrorState title="Validation / API error" message={error} />}

        {kind === "task" && (
          <>
            <FormField label="Task Title" htmlFor="qc-task-title" required>
              <Input
                id="qc-task-title"
                name="title"
                required
                minLength={2}
                placeholder="Review quarterly vendor renewal"
                autoFocus
              />
            </FormField>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Priority" htmlFor="qc-task-priority">
                <Select id="qc-task-priority" name="priority" defaultValue="medium">
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </Select>
              </FormField>
              <FormField label="Due Date" htmlFor="qc-task-due">
                <Input id="qc-task-due" name="due_date" type="date" />
              </FormField>
              <FormField label="Start Date" htmlFor="qc-task-start">
                <Input id="qc-task-start" name="start_date" type="date" />
              </FormField>
              <FormField label="Est. Hours" htmlFor="qc-task-hours">
                <Input
                  id="qc-task-hours"
                  name="estimated_hours"
                  type="number"
                  min="0"
                  step="0.25"
                  placeholder="4.0"
                />
              </FormField>
            </div>
            {canReadProjects && (
              <FormField label="Project (Optional)" htmlFor="qc-task-project">
                <Select id="qc-task-project" name="project_id" defaultValue="">
                  <option value="">Standalone task (no project)</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            )}
            <FormField label="Description" htmlFor="qc-task-desc">
              <Textarea
                id="qc-task-desc"
                name="description"
                placeholder="Operational context or acceptance criteria..."
              />
            </FormField>
            {defaultAssigneeUserId && (
              <label className="flex items-center gap-2 text-xs font-medium text-[var(--nbos-ink-secondary)]">
                <input
                  type="checkbox"
                  name="assign_to_me"
                  defaultChecked
                  className="h-4 w-4 rounded border-[var(--nbos-border-strong)] accent-[var(--nbos-accent)]"
                />
                Assign this task to me
              </label>
            )}
          </>
        )}

        {kind === "lead" && (
          <>
            <FormField label="Full Name" htmlFor="qc-lead-name" required>
              <Input
                id="qc-lead-name"
                name="full_name"
                required
                minLength={2}
                placeholder="Aarav Sharma"
                autoFocus
              />
            </FormField>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Email" htmlFor="qc-lead-email">
                <Input
                  id="qc-lead-email"
                  name="email"
                  type="email"
                  placeholder="aarav@company.com"
                />
              </FormField>
              <FormField label="Source" htmlFor="qc-lead-source">
                <Select id="qc-lead-source" name="source" defaultValue="inbound">
                  <option value="inbound">Inbound</option>
                  <option value="outbound">Outbound</option>
                  <option value="referral">Referral</option>
                  <option value="partner">Partner</option>
                </Select>
              </FormField>
            </div>
            <FormField label="Company Name" htmlFor="qc-lead-company">
              <Input
                id="qc-lead-company"
                name="company_name"
                placeholder="Northstar Logistics"
              />
            </FormField>
          </>
        )}

        {kind === "project" && (
          <>
            <FormField label="Project Name" htmlFor="qc-proj-name" required>
              <Input
                id="qc-proj-name"
                name="name"
                required
                minLength={2}
                placeholder="ERP Warehouse Rollout"
                autoFocus
              />
            </FormField>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Status" htmlFor="qc-proj-status">
                <Select id="qc-proj-status" name="status" defaultValue="active">
                  <option value="planned">Planned</option>
                  <option value="active">Active</option>
                  <option value="on_hold">On Hold</option>
                </Select>
              </FormField>
              <FormField label="Priority" htmlFor="qc-proj-priority">
                <Select id="qc-proj-priority" name="priority" defaultValue="medium">
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </Select>
              </FormField>
              <FormField label="Start Date" htmlFor="qc-proj-start">
                <Input id="qc-proj-start" name="start_date" type="date" />
              </FormField>
              <FormField label="Target End Date" htmlFor="qc-proj-end">
                <Input id="qc-proj-end" name="target_end_date" type="date" />
              </FormField>
            </div>
            <FormField label="Description" htmlFor="qc-proj-desc">
              <Textarea
                id="qc-proj-desc"
                name="description"
                placeholder="Deliverables, scope, and rollout schedule..."
              />
            </FormField>
          </>
        )}

        {kind === "expense" && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Type" htmlFor="qc-tx-kind">
                <Select id="qc-tx-kind" name="tx_kind" defaultValue="expense">
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                </Select>
              </FormField>
              <FormField label={`Amount (${currency})`} htmlFor="qc-tx-amount" required>
                <Input
                  id="qc-tx-amount"
                  name="amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="250.00"
                  autoFocus
                />
              </FormField>
            </div>
            <FormField label="Transaction Date" htmlFor="qc-tx-date" required>
              <Input
                id="qc-tx-date"
                name="transaction_date"
                type="date"
                required
                defaultValue={formatLocalDateKey(new Date())}
              />
            </FormField>
            <FormField label="Description" htmlFor="qc-tx-desc" required>
              <Input
                id="qc-tx-desc"
                name="description"
                required
                minLength={2}
                placeholder="Cloud infrastructure monthly billing"
              />
            </FormField>
          </>
        )}

        <div className="flex justify-end gap-2 border-t border-[var(--nbos-border-subtle)] pt-4">
          <Button type="button" variant="secondary" onClick={handleClose}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            Save record
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
