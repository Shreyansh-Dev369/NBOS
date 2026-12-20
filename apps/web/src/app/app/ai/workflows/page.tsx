"use client";

import { useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Workflow,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  AIWorkflowRead,
  AIWorkflowRunRead,
  AIWorkflowSuggestResponse,
} from "@/lib/types";
import { AISubNav } from "@/components/ai/ai-subnav";
import {
  ModuleAccessGuard,
  formatDisplayDateTime,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import {
  FormField,
  Input,
  Select,
  Textarea,
  ValidationMessage,
} from "@/components/ui/form-field";
import { MetricStrip } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { SectionTabs } from "@/components/ui/section-tabs";
import { Switch } from "@/components/ui/selection-controls";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { useToast } from "@/components/ui/toast";

type WorkflowTab = "definitions" | "runs";

const TRIGGER_EVENTS = [
  { value: "lead.created", label: "CRM · Lead created (lead.created)" },
  { value: "deal.won", label: "CRM · Deal won (deal.won)" },
  { value: "invoice.created", label: "Finance · Invoice created (invoice.created)" },
  { value: "invoice.overdue", label: "Finance · Invoice overdue (invoice.overdue)" },
  { value: "payment.recorded", label: "Finance · Payment recorded (payment.recorded)" },
  { value: "project.created", label: "Projects · Project created (project.created)" },
  { value: "project.delayed", label: "Projects · Project delayed (project.delayed)" },
  { value: "task.assigned", label: "Tasks · Task assigned (task.assigned)" },
  { value: "task.overdue", label: "Tasks · Task overdue (task.overdue)" },
  { value: "milestone.completed", label: "Projects · Milestone completed (milestone.completed)" },
] as const;

const CONDITION_OPS = [
  { value: "eq", label: "equals (eq)" },
  { value: "neq", label: "not equals (neq)" },
  { value: "contains", label: "contains" },
  { value: "gt", label: "greater than (gt)" },
  { value: "gte", label: "greater or equal (gte)" },
  { value: "lt", label: "less than (lt)" },
  { value: "lte", label: "less or equal (lte)" },
  { value: "in", label: "in list" },
] as const;

const ACTION_TYPES = [
  { value: "create_task", label: "Create task" },
  { value: "create_notification", label: "Send in-app notification" },
  { value: "assign_task", label: "Assign existing task" },
  { value: "generate_summary", label: "Generate AI/event summary" },
  { value: "prepare_draft", label: "Prepare communication draft (no auto-send)" },
  { value: "request_approval", label: "Request human approval" },
] as const;

function defaultPayloadSampleForEvent(trigger: string): string {
  const samples: Record<string, Record<string, unknown>> = {
    "lead.created": {
      lead_id: "sample-lead-01",
      full_name: "Inbound Enterprise Lead",
      source: "referral",
      estimated_value: 25000,
    },
    "deal.won": {
      deal_id: "sample-deal-01",
      title: "Annual Platform Rollout",
      amount: 42000,
      customer_name: "Meridian Manufacturing",
    },
    "invoice.created": {
      invoice_id: "sample-inv-01",
      invoice_number: "INV-1042",
      total_amount: 8500,
    },
    "invoice.overdue": {
      invoice_id: "sample-inv-02",
      invoice_number: "INV-1019",
      balance_due: 4200,
    },
    "payment.recorded": {
      payment_id: "sample-pay-01",
      amount: 4200,
      method: "bank_transfer",
    },
    "project.created": {
      project_id: "sample-proj-01",
      code: "PRJ-401",
      name: "ERP Rollout",
    },
    "project.delayed": {
      project_id: "sample-proj-02",
      code: "PRJ-388",
      name: "Warehouse Onboarding",
    },
    "task.assigned": {
      task_id: "sample-task-01",
      title: "Verify onboarding checklist",
      priority: "high",
    },
    "task.overdue": {
      task_id: "sample-task-02",
      title: "Follow up on tax compliance doc",
      priority: "urgent",
    },
    "milestone.completed": {
      milestone_id: "sample-ms-01",
      title: "UAT Sign-off",
      project_code: "PRJ-401",
    },
  };
  return JSON.stringify(samples[trigger] ?? { event: trigger }, null, 2);
}

interface ConditionDraftRow {
  field: string;
  op: string;
  value: string;
}

interface ActionDraftRow {
  action_type: string;
  title: string;
  body: string;
  priority: string;
  required_permission: string;
  task_id?: string;
  assignee_user_id?: string;
  proposal_action_type?: string;
}

interface WorkflowsPayload {
  workflows: AIWorkflowRead[];
  runs: AIWorkflowRunRead[];
}

export default function AIWorkflowsPage() {
  return (
    <ModuleAccessGuard
      moduleCode="ai_assistant"
      moduleName="Workflow Automation"
      permission="ai.workflows.read"
      loadingLabel="Loading AI workflow automations..."
    >
      <AIWorkflowsInner />
    </ModuleAccessGuard>
  );
}

function AIWorkflowsInner() {
  const { activeOrgId, hasPermission } = useAuth();
  const toast = useToast();
  const orgId = activeOrgId ?? "";
  const canManage = hasPermission("ai.workflows.manage");

  const [tab, setTab] = useState<WorkflowTab>("definitions");
  const [goalInput, setGoalInput] = useState("");
  const [suggesting, setSuggesting] = useState(false);
  const [suggestionNote, setSuggestionNote] = useState<string | null>(null);

  // Create workflow modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [wfName, setWfName] = useState("");
  const [wfDescription, setWfDescription] = useState("");
  const [wfTrigger, setWfTrigger] = useState("lead.created");
  const [wfEnabled, setWfEnabled] = useState(true);
  const [wfRetryLimit, setWfRetryLimit] = useState("2");
  const [conditions, setConditions] = useState<ConditionDraftRow[]>([]);
  const [actions, setActions] = useState<ActionDraftRow[]>([
    {
      action_type: "create_task",
      title: "Follow up on {full_name}",
      body: "Triggered automatically from NBOS workflow.",
      priority: "medium",
      required_permission: "org.read",
    },
  ]);

  // Action/inspection state
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AIWorkflowRead | null>(null);
  const [testTarget, setTestTarget] = useState<AIWorkflowRead | null>(null);
  const [testPayloadJson, setTestPayloadJson] = useState("{}");
  const [testEventId, setTestEventId] = useState("");
  const [testRunning, setTestRunning] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [inspectedRun, setInspectedRun] = useState<AIWorkflowRunRead | null>(null);

  const { data, loading, error, reload } = useAsyncResource<WorkflowsPayload>(
    async () => {
      const [workflows, runs] = await Promise.all([
        apiFetch<AIWorkflowRead[]>(`/api/v1/organizations/${orgId}/ai/workflows`),
        apiFetch<AIWorkflowRunRead[]>(
          `/api/v1/organizations/${orgId}/ai/workflows/runs`
        ),
      ]);
      return { workflows, runs };
    },
    { workflows: [], runs: [] },
    Boolean(orgId),
    [orgId]
  );

  function openNewWorkflowDialog() {
    setFormError(null);
    setWfName("");
    setWfDescription("");
    setWfTrigger("lead.created");
    setWfEnabled(true);
    setWfRetryLimit("2");
    setConditions([]);
    setActions([
      {
        action_type: "create_task",
        title: "Follow up on {full_name}",
        body: "Triggered automatically from NBOS event.",
        priority: "medium",
        required_permission: "org.read",
      },
    ]);
    setCreateOpen(true);
  }

  async function handleSuggestWorkflow(e: FormEvent) {
    e.preventDefault();
    if (!goalInput.trim()) return;
    setSuggesting(true);
    setSuggestionNote(null);
    try {
      const res = await apiFetch<AIWorkflowSuggestResponse>(
        `/api/v1/organizations/${orgId}/ai/workflows/suggest`,
        {
          method: "POST",
          body: JSON.stringify({ goal: goalInput.trim() }),
        }
      );
      setSuggestionNote(
        `${res.used_llm ? "AI-drafted" : "Deterministic template"} (${res.provider_status}): ${
          res.explanation
        }`
      );
      setWfName(res.draft.name);
      setWfDescription(res.draft.description);
      setWfTrigger(res.draft.trigger_event);
      setWfEnabled(res.draft.is_enabled);
      setWfRetryLimit(String(res.draft.retry_limit));
      setConditions(
        res.draft.conditions.map((c) => ({
          field: c.field,
          op: c.op,
          value: String(c.value ?? ""),
        }))
      );
      setActions(
        res.draft.actions.map((a) => ({
          action_type: a.action_type,
          title: String(a.config.title ?? a.config.subject ?? "Automation action"),
          body: String(a.config.body ?? a.config.description ?? ""),
          priority: String(a.config.priority ?? "medium"),
          required_permission: String(a.config.required_permission ?? "org.read"),
        }))
      );
      setFormError(null);
      setCreateOpen(true);
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : "Failed to draft workflow."
      );
    } finally {
      setSuggesting(false);
    }
  }

  async function handleCreateWorkflow(e: FormEvent) {
    e.preventDefault();
    if (!wfName.trim()) {
      setFormError("Workflow name is required.");
      return;
    }
    if (actions.length === 0) {
      setFormError("Add at least one structured workflow action.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await apiFetch<AIWorkflowRead>(
        `/api/v1/organizations/${orgId}/ai/workflows`,
        {
          method: "POST",
          body: JSON.stringify({
            name: wfName.trim(),
            description: wfDescription.trim(),
            trigger_event: wfTrigger,
            conditions: conditions
              .filter((c) => c.field.trim())
              .map((c) => ({
                field: c.field.trim(),
                op: c.op,
                value: c.value,
              })),
            actions: actions.map((a) => {
              if (a.action_type === "create_task") {
                return {
                  action_type: "create_task",
                  config: {
                    title: a.title || "Workflow follow-up task",
                    description: a.body,
                    priority: a.priority || "medium",
                  },
                };
              }
              if (a.action_type === "create_notification") {
                return {
                  action_type: "create_notification",
                  config: {
                    title: a.title || wfName.trim(),
                    body: a.body || "Triggered workflow notification.",
                    required_permission: a.required_permission || "org.read",
                  },
                };
              }
              if (a.action_type === "prepare_draft") {
                return {
                  action_type: "prepare_draft",
                  config: {
                    subject: a.title || `Draft for ${wfTrigger}`,
                    body: a.body || "Prepared draft message.",
                  },
                };
              }
              if (a.action_type === "assign_task") {
                return {
                  action_type: "assign_task",
                  config: {
                    task_id: a.task_id?.trim() || undefined,
                    assignee_user_id: a.assignee_user_id?.trim() || "",
                  },
                };
              }
              if (a.action_type === "request_approval") {
                return {
                  action_type: "request_approval",
                  config: {
                    proposal_action_type: a.proposal_action_type || "create_task",
                    title: a.title || "Review workflow item",
                    preview_summary: a.body || `Approval requested by ${wfName.trim()}`,
                  },
                };
              }
              return {
                action_type: a.action_type,
                config: {
                  title: a.title,
                  description: a.body,
                },
              };
            }),
            is_enabled: wfEnabled,
            retry_limit: Math.max(0, Math.min(5, Number(wfRetryLimit) || 2)),
          }),
        }
      );
      toast.success("Workflow definition saved.");
      setCreateOpen(false);
      reload();
    } catch (err) {
      setFormError(
        err instanceof ApiClientError ? err.message : "Failed to save workflow."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleWorkflow(wf: AIWorkflowRead) {
    setBusyId(wf.id);
    try {
      await apiFetch<AIWorkflowRead>(
        `/api/v1/organizations/${orgId}/ai/workflows/${wf.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ is_enabled: !wf.is_enabled }),
        }
      );
      toast.success(`Workflow '${wf.name}' ${!wf.is_enabled ? "enabled" : "disabled"}.`);
      reload();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Update failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteWorkflow() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/ai/workflows/${deleteTarget.id}`,
        { method: "DELETE" }
      );
      toast.success(`Workflow '${deleteTarget.name}' deleted.`);
      setDeleteTarget(null);
      reload();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Delete failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleTestRun(e: FormEvent) {
    e.preventDefault();
    if (!testTarget) return;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(testPayloadJson || "{}") as Record<string, unknown>;
    } catch {
      setTestError("Sample payload must be valid JSON.");
      return;
    }
    setTestRunning(true);
    setTestError(null);
    try {
      const run = await apiFetch<AIWorkflowRunRead>(
        `/api/v1/organizations/${orgId}/ai/workflows/${testTarget.id}/test`,
        {
          method: "POST",
          body: JSON.stringify({
            payload: parsed,
            event_id: testEventId.trim() || null,
          }),
        }
      );
      toast.success(`Test run finished (${run.status}).`);
      setTestTarget(null);
      setInspectedRun(run);
      setTab("runs");
      reload();
    } catch (err) {
      setTestError(err instanceof ApiClientError ? err.message : "Test execution failed.");
    } finally {
      setTestRunning(false);
    }
  }

  async function handleRetryRun(run: AIWorkflowRunRead) {
    setBusyId(run.id);
    try {
      const retried = await apiFetch<AIWorkflowRunRead>(
        `/api/v1/organizations/${orgId}/ai/workflows/runs/${run.id}/retry`,
        { method: "POST" }
      );
      toast.success(`Retry attempt #${retried.attempt_count}: ${retried.status}.`);
      reload();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Retry failed.");
    } finally {
      setBusyId(null);
    }
  }

  const enabledCount = data.workflows.filter((w) => w.is_enabled).length;
  const succeededCount = data.runs.filter((r) => r.status === "succeeded").length;
  const failedCount = data.runs.filter((r) => r.status === "failed").length;

  const wfColumns: TableColumn<AIWorkflowRead>[] = [
    {
      key: "name",
      header: "Workflow",
      render: (wf) => (
        <div>
          <p className="font-semibold text-[var(--nbos-ink-primary)]">{wf.name}</p>
          {wf.description && (
            <p className="mt-0.5 line-clamp-1 max-w-sm text-xs text-[var(--nbos-ink-muted)]">
              {wf.description}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "trigger",
      header: "Internal Trigger",
      render: (wf) => (
        <span className="nbos-mono rounded bg-[var(--nbos-surface-2)] px-2 py-0.5 text-xs text-[var(--nbos-ink-secondary)]">
          {wf.trigger_event}
        </span>
      ),
    },
    {
      key: "rules",
      header: "Conditions & Actions",
      render: (wf) => (
        <div className="space-y-0.5 text-xs text-[var(--nbos-ink-secondary)]">
          <p>{wf.conditions_json.length} condition(s)</p>
          <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {wf.actions_json.map((a) => a.action_type).join(" → ")}
          </p>
        </div>
      ),
    },
    {
      key: "state",
      header: "State",
      render: (wf) => (
        <div className="flex items-center gap-2">
          <Badge tone={wf.is_enabled ? "success" : "neutral"}>
            {wf.is_enabled ? "Enabled" : "Disabled"}
          </Badge>
          {canManage && (
            <Button
              size="sm"
              variant="ghost"
              disabled={busyId === wf.id}
              onClick={() => handleToggleWorkflow(wf)}
            >
              {wf.is_enabled ? "Disable" : "Enable"}
            </Button>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (wf) => (
        <div className="flex flex-wrap justify-end gap-2">
          {canManage && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setTestTarget(wf);
                setTestPayloadJson(defaultPayloadSampleForEvent(wf.trigger_event));
                setTestEventId("");
                setTestError(null);
              }}
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Test
            </Button>
          )}
          {canManage && (
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Delete workflow ${wf.name}`}
              onClick={() => setDeleteTarget(wf)}
            >
              <Trash2 className="h-3.5 w-3.5 text-[var(--nbos-danger)]" aria-hidden="true" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  const runColumns: TableColumn<AIWorkflowRunRead>[] = [
    {
      key: "workflow",
      header: "Workflow",
      render: (run) => (
        <div>
          <p className="font-semibold text-[var(--nbos-ink-primary)]">
            {run.workflow_name || "Workflow"}
          </p>
          <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {run.event_type} · {run.event_id}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Outcome",
      render: (run) => (
        <div className="flex items-center gap-1.5">
          {run.status === "succeeded" ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-[var(--nbos-success)]" aria-hidden="true" />
          ) : (
            <XCircle className="h-3.5 w-3.5 text-[var(--nbos-danger)]" aria-hidden="true" />
          )}
          <Badge tone={getStatusBadgeTone(run.status)}>{run.status}</Badge>
        </div>
      ),
    },
    {
      key: "attempts",
      header: "Attempts",
      align: "right",
      render: (run) => <span className="nbos-num text-xs">{run.attempt_count}</span>,
    },
    {
      key: "summary",
      header: "Result / Error",
      render: (run) => (
        <span className="line-clamp-2 max-w-xs text-xs text-[var(--nbos-ink-secondary)]">
          {run.error_message ||
            `${run.action_results_json.length} action(s) executed cleanly`}
        </span>
      ),
    },
    {
      key: "started",
      header: "Started",
      render: (run) => (
        <span className="text-xs text-[var(--nbos-ink-muted)]">
          {formatDisplayDateTime(run.started_at)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (run) => (
        <div className="flex justify-end gap-2">
          {canManage && run.status === "failed" && (
            <Button
              size="sm"
              variant="secondary"
              loading={busyId === run.id}
              onClick={() => handleRetryRun(run)}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setInspectedRun(run)}>
            Details
          </Button>
        </div>
      ),
    },
  ];

  return (
    <AppShell
      title="Workflow Automation"
      subtitle="Event-driven internal rules connected to CRM, Finance, Projects, and Tasks with idempotency."
      actions={
        canManage ? (
          <Button size="sm" onClick={openNewWorkflowDialog}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            New workflow
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        <AISubNav />

        {loading && <LoadingState label="Loading automation rules and execution logs..." />}
        {error && !loading && <ErrorState message={error} onRetry={reload} />}

        {!loading && !error && (
          <>
            <MetricStrip
              items={[
                {
                  label: "Workflow Rules",
                  value: data.workflows.length,
                  hint: `${enabledCount} active`,
                },
                {
                  label: "Execution Runs",
                  value: data.runs.length,
                  tone: "accent",
                  hint: "Idempotent by trigger + event_id",
                },
                {
                  label: "Succeeded",
                  value: succeededCount,
                  tone: "success",
                },
                {
                  label: "Failed",
                  value: failedCount,
                  tone: failedCount > 0 ? "danger" : "default",
                },
              ]}
            />

            {canManage && (
              <PagePanel
                title="AI-Assisted Workflow Builder"
                subtitle="Describe an operational trigger-to-action rule in plain language. Output is strictly validated into structured workflow definitions — never arbitrary code."
              >
                <form
                  onSubmit={handleSuggestWorkflow}
                  className="flex flex-col gap-3 sm:flex-row sm:items-end"
                >
                  <div className="min-w-0 flex-1">
                    <FormField label="Automation goal" htmlFor="wf-goal-input">
                      <Input
                        id="wf-goal-input"
                        value={goalInput}
                        onChange={(e) => setGoalInput(e.target.value)}
                        placeholder="e.g. When a new CRM lead is created, create a follow-up qualification task"
                      />
                    </FormField>
                  </div>
                  <Button
                    type="submit"
                    variant="secondary"
                    loading={suggesting}
                    disabled={!goalInput.trim()}
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Draft structured rule
                  </Button>
                </form>
                {suggestionNote && (
                  <p className="mt-2.5 text-xs text-[var(--nbos-ink-secondary)]">
                    {suggestionNote}
                  </p>
                )}
              </PagePanel>
            )}

            <SectionTabs
              value={tab}
              onChange={setTab}
              ariaLabel="Workflow views"
              tabs={[
                {
                  code: "definitions",
                  label: "Workflow Rules",
                  count: data.workflows.length,
                },
                {
                  code: "runs",
                  label: "Execution History",
                  count: data.runs.length,
                },
              ]}
            />

            {tab === "definitions" && (
              <DataTable
                columns={wfColumns}
                rows={data.workflows}
                rowKey={(w) => w.id}
                emptyTitle="No workflow automations defined"
                emptyDescription="Create a structured automation triggered by CRM, Finance, Project, or Task events."
                emptyAction={
                  canManage ? (
                    <Button size="sm" onClick={openNewWorkflowDialog}>
                      <Workflow className="h-3.5 w-3.5" aria-hidden="true" />
                      Create first workflow
                    </Button>
                  ) : undefined
                }
              />
            )}

            {tab === "runs" && (
              <DataTable
                columns={runColumns}
                rows={data.runs}
                rowKey={(r) => r.id}
                emptyTitle="No workflow runs recorded"
                emptyDescription="Runs appear when enabled workflows match real NBOS events or manual test runs."
              />
            )}
          </>
        )}
      </div>

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Workflow Automation"
        description="Configure an internal business event trigger, optional conditions, and bounded actions."
        size="lg"
      >
        <form onSubmit={handleCreateWorkflow} className="space-y-4">
          <FormField label="Workflow Name" htmlFor="wf-name" required>
            <Input
              id="wf-name"
              value={wfName}
              onChange={(e) => setWfName(e.target.value)}
              placeholder="Inbound Lead Qualification Task"
            />
          </FormField>

          <FormField label="Description" htmlFor="wf-desc">
            <Textarea
              id="wf-desc"
              rows={2}
              value={wfDescription}
              onChange={(e) => setWfDescription(e.target.value)}
              placeholder="Explain what operational process this rule automates."
            />
          </FormField>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Internal Trigger Event" htmlFor="wf-trigger" required>
              <Select
                id="wf-trigger"
                value={wfTrigger}
                onChange={(e) => setWfTrigger(e.target.value)}
              >
                {TRIGGER_EVENTS.map((ev) => (
                  <option key={ev.value} value={ev.value}>
                    {ev.label}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label="Retry Limit" htmlFor="wf-retry">
              <Input
                id="wf-retry"
                type="number"
                min={0}
                max={5}
                value={wfRetryLimit}
                onChange={(e) => setWfRetryLimit(e.target.value)}
              />
            </FormField>
          </div>

          <div className="space-y-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[var(--nbos-ink-primary)]">
                Conditions ({conditions.length})
              </p>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setConditions((prev) => [
                    ...prev,
                    { field: "source", op: "eq", value: "" },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add condition
              </Button>
            </div>
            {conditions.length === 0 ? (
              <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                No conditions — matches every occurrence of the selected trigger event.
              </p>
            ) : (
              conditions.map((cond, idx) => (
                <div key={idx} className="grid gap-2 sm:grid-cols-[1fr_140px_1fr_auto]">
                  <Input
                    aria-label={`Condition ${idx + 1} field`}
                    placeholder="Payload field (e.g. amount)"
                    value={cond.field}
                    onChange={(e) =>
                      setConditions((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, field: e.target.value } : c))
                      )
                    }
                  />
                  <Select
                    aria-label={`Condition ${idx + 1} operator`}
                    value={cond.op}
                    onChange={(e) =>
                      setConditions((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, op: e.target.value } : c))
                      )
                    }
                  >
                    {CONDITION_OPS.map((op) => (
                      <option key={op.value} value={op.value}>
                        {op.label}
                      </option>
                    ))}
                  </Select>
                  <Input
                    aria-label={`Condition ${idx + 1} value`}
                    placeholder="Expected value"
                    value={cond.value}
                    onChange={(e) =>
                      setConditions((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, value: e.target.value } : c))
                      )
                    }
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setConditions((prev) => prev.filter((_, i) => i !== idx))
                    }
                  >
                    Remove
                  </Button>
                </div>
              ))
            )}
          </div>

          <div className="space-y-3 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[var(--nbos-ink-primary)]">
                Actions ({actions.length})
              </p>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setActions((prev) => [
                    ...prev,
                    {
                      action_type: "create_notification",
                      title: "Automation triggered",
                      body: "Review recent business activity.",
                      priority: "medium",
                      required_permission: "org.read",
                    },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add action
              </Button>
            </div>
            {actions.map((act, idx) => (
              <div
                key={idx}
                className="space-y-2 rounded border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)]/40 p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <Select
                    aria-label={`Action ${idx + 1} type`}
                    value={act.action_type}
                    onChange={(e) =>
                      setActions((prev) =>
                        prev.map((a, i) =>
                          i === idx ? { ...a, action_type: e.target.value } : a
                        )
                      )
                    }
                    className="flex-1"
                  >
                    {ACTION_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </Select>
                  {actions.length > 1 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setActions((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      Remove
                    </Button>
                  )}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    aria-label={`Action ${idx + 1} title`}
                    placeholder="Title / subject (supports {{field}})"
                    value={act.title}
                    onChange={(e) =>
                      setActions((prev) =>
                        prev.map((a, i) => (i === idx ? { ...a, title: e.target.value } : a))
                      )
                    }
                  />
                  <Select
                    aria-label={`Action ${idx + 1} priority`}
                    value={act.priority}
                    onChange={(e) =>
                      setActions((prev) =>
                        prev.map((a, i) =>
                          i === idx ? { ...a, priority: e.target.value } : a
                        )
                      )
                    }
                  >
                    <option value="low">Priority: low</option>
                    <option value="medium">Priority: medium</option>
                    <option value="high">Priority: high</option>
                    <option value="urgent">Priority: urgent</option>
                  </Select>
                </div>
                <Input
                  aria-label={`Action ${idx + 1} body`}
                  placeholder="Body / description / approval summary"
                  value={act.body}
                  onChange={(e) =>
                    setActions((prev) =>
                      prev.map((a, i) => (i === idx ? { ...a, body: e.target.value } : a))
                    )
                  }
                />
                {act.action_type === "assign_task" && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      aria-label={`Action ${idx + 1} target task ID`}
                      placeholder="Target task UUID (optional if event includes task_id)"
                      value={act.task_id ?? ""}
                      onChange={(e) =>
                        setActions((prev) =>
                          prev.map((a, i) =>
                            i === idx ? { ...a, task_id: e.target.value } : a
                          )
                        )
                      }
                    />
                    <Input
                      aria-label={`Action ${idx + 1} assignee user ID`}
                      placeholder="Assignee user UUID (required)"
                      value={act.assignee_user_id ?? ""}
                      onChange={(e) =>
                        setActions((prev) =>
                          prev.map((a, i) =>
                            i === idx ? { ...a, assignee_user_id: e.target.value } : a
                          )
                        )
                      }
                    />
                  </div>
                )}
                {act.action_type === "create_notification" && (
                  <Input
                    aria-label={`Action ${idx + 1} required permission`}
                    placeholder="Required permission (e.g. org.read, finance.read)"
                    value={act.required_permission}
                    onChange={(e) =>
                      setActions((prev) =>
                        prev.map((a, i) =>
                          i === idx ? { ...a, required_permission: e.target.value } : a
                        )
                      )
                    }
                  />
                )}
                {act.action_type === "request_approval" && (
                  <Select
                    aria-label={`Action ${idx + 1} proposal action type`}
                    value={act.proposal_action_type || "create_task"}
                    onChange={(e) =>
                      setActions((prev) =>
                        prev.map((a, i) =>
                          i === idx ? { ...a, proposal_action_type: e.target.value } : a
                        )
                      )
                    }
                  >
                    <option value="create_task">Approval action: create_task</option>
                    <option value="create_project">Approval action: create_project</option>
                    <option value="create_crm_followup_task">
                      Approval action: create_crm_followup_task
                    </option>
                    <option value="draft_customer_communication">
                      Approval action: draft_customer_communication
                    </option>
                  </Select>
                )}
              </div>
            ))}
          </div>

          <Switch
            checked={wfEnabled}
            onChange={setWfEnabled}
            label="Enable workflow immediately"
            description="When disabled, the rule is saved safely without firing on live events."
          />

          {formError && <ValidationMessage message={formError} tone="error" />}

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save workflow
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(testTarget)}
        onClose={() => setTestTarget(null)}
        title={testTarget ? `Test Workflow: ${testTarget.name}` : "Test Workflow"}
        description="Execute this workflow synchronously against a sample event payload."
      >
        {testTarget && (
          <form onSubmit={handleTestRun} className="space-y-4">
            <FormField label="Optional Idempotency Event ID" htmlFor="wf-test-evid">
              <Input
                id="wf-test-evid"
                value={testEventId}
                onChange={(e) => setTestEventId(e.target.value)}
                placeholder="Leave blank for unique manual event ID"
              />
            </FormField>
            <FormField label="Event Payload (JSON)" htmlFor="wf-test-json" required>
              <Textarea
                id="wf-test-json"
                rows={7}
                className="nbos-mono text-xs"
                value={testPayloadJson}
                onChange={(e) => setTestPayloadJson(e.target.value)}
              />
            </FormField>
            {testError && <ValidationMessage message={testError} tone="error" />}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setTestTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={testRunning}>
                Execute test run
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog
        open={Boolean(inspectedRun)}
        onClose={() => setInspectedRun(null)}
        title={
          inspectedRun ? `Execution Run: ${inspectedRun.workflow_name}` : "Execution Run"
        }
        size="lg"
      >
        {inspectedRun && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={getStatusBadgeTone(inspectedRun.status)}>
                {inspectedRun.status}
              </Badge>
              <span className="nbos-mono text-[var(--nbos-ink-muted)]">
                {inspectedRun.event_type} · {inspectedRun.event_id} · attempts:{" "}
                {inspectedRun.attempt_count}
              </span>
            </div>
            {inspectedRun.error_message && (
              <ValidationMessage message={inspectedRun.error_message} tone="error" />
            )}
            <div>
              <p className="font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                Trigger Payload
              </p>
              <pre className="mt-1 max-h-40 overflow-auto rounded border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-2.5 nbos-mono text-[11px]">
                {JSON.stringify(inspectedRun.trigger_payload_json, null, 2)}
              </pre>
            </div>
            <div>
              <p className="font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                Action Results
              </p>
              <pre className="mt-1 max-h-56 overflow-auto rounded border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-2.5 nbos-mono text-[11px]">
                {JSON.stringify(inspectedRun.action_results_json, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Dialog>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title="Delete workflow definition"
        description={
          deleteTarget
            ? `Delete '${deleteTarget.name}' and its recorded execution history?`
            : ""
        }
        confirmLabel="Confirm delete"
        tone="danger"
        loading={Boolean(deleteTarget && busyId === deleteTarget.id)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteWorkflow}
      />
    </AppShell>
  );
}
