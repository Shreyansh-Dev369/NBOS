"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Lock,
  Play,
  ShieldCheck,
  Wrench,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  AIAgentRunRead,
  AIAgentSpecRead,
  AIKnowledgeCollectionRead,
  AIModelConfigRead,
  AIProviderStatusRead,
  AIToolSpecRead,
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
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { DataTableToolbar } from "@/components/ui/data-table-toolbar";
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
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";
import { useToast } from "@/components/ui/toast";

type AgentsTab = "agents" | "runs" | "tools";

interface AgentsWorkspacePayload {
  status: AIProviderStatusRead | null;
  agents: AIAgentSpecRead[];
  tools: AIToolSpecRead[];
  models: AIModelConfigRead[];
  collections: AIKnowledgeCollectionRead[];
  runs: AIAgentRunRead[];
}

const INITIAL_PAYLOAD: AgentsWorkspacePayload = {
  status: null,
  agents: [],
  tools: [],
  models: [],
  collections: [],
  runs: [],
};

function getRiskTone(risk: string): "info" | "warning" | "danger" | "neutral" {
  if (risk === "read_only") return "info";
  if (risk === "low_risk_write") return "warning";
  if (risk === "sensitive_write" || risk === "high_impact") return "danger";
  return "neutral";
}

function formatRiskLabel(risk: string): string {
  return risk.replace(/_/g, " ");
}

export default function AIAgentsPage() {
  return (
    <ModuleAccessGuard
      moduleCode="ai_assistant"
      moduleName="AI Agents & Tools"
      permission="ai.use"
      loadingLabel="Loading specialist agents and tool registry..."
    >
      <AIAgentsInner />
    </ModuleAccessGuard>
  );
}

function AIAgentsInner() {
  const { activeOrgId, hasPermission } = useAuth();
  const toast = useToast();
  const orgId = activeOrgId ?? "";
  const canApprove = hasPermission("ai.approve");

  const [tab, setTab] = useState<AgentsTab>("agents");
  const [selectedAgentCode, setSelectedAgentCode] = useState<string>("");
  const [goal, setGoal] = useState("");
  const [modelId, setModelId] = useState("");
  const [collectionId, setCollectionId] = useState("");
  const [includeKnowledge, setIncludeKnowledge] = useState(true);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [latestRun, setLatestRun] = useState<AIAgentRunRead | null>(null);

  const [inspectedRun, setInspectedRun] = useState<AIAgentRunRead | null>(null);
  const [inspectedTool, setInspectedTool] = useState<AIToolSpecRead | null>(null);
  const [toolSearch, setToolSearch] = useState("");
  const [toolRiskFilter, setToolRiskFilter] = useState("");
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<AgentsWorkspacePayload>(
    async () => {
      const [status, agents, tools, models, collections, runs] = await Promise.all([
        apiFetch<AIProviderStatusRead>(`/api/v1/organizations/${orgId}/ai/status`),
        apiFetch<AIAgentSpecRead[]>(`/api/v1/organizations/${orgId}/ai/agents`),
        apiFetch<AIToolSpecRead[]>(`/api/v1/organizations/${orgId}/ai/tools`),
        apiFetch<AIModelConfigRead[]>(`/api/v1/organizations/${orgId}/ai/models`),
        apiFetch<AIKnowledgeCollectionRead[]>(
          `/api/v1/organizations/${orgId}/ai/collections`
        ),
        apiFetch<AIAgentRunRead[]>(`/api/v1/organizations/${orgId}/ai/agent-runs`),
      ]);
      return { status, agents, tools, models, collections, runs };
    },
    INITIAL_PAYLOAD,
    Boolean(orgId),
    [orgId]
  );

  const agents = data.agents;
  const activeAgent =
    agents.find((a) => a.agent_code === selectedAgentCode) ?? agents[0] ?? null;
  const chatModels = data.models.filter(
    (m) => m.capability === "chat" && m.is_enabled && m.configured_in_env
  );

  const permittedAgentsCount = agents.filter((a) => a.caller_authorized).length;
  const permittedToolsCount = data.tools.filter((t) => t.allowed_for_caller).length;
  const pendingProposalCount = data.runs.reduce(
    (sum, run) =>
      sum +
      run.proposed_actions.filter(
        (a) => a.status === "pending" || a.status === "pending_approval"
      ).length,
    0
  );

  async function handleRunAgent(e: FormEvent) {
    e.preventDefault();
    if (!activeAgent) return;
    if (!goal.trim()) {
      setRunError("Provide an operational goal or question for the specialist agent.");
      return;
    }
    setRunning(true);
    setRunError(null);
    try {
      const result = await apiFetch<AIAgentRunRead>(
        `/api/v1/organizations/${orgId}/ai/agents/${activeAgent.agent_code}/run`,
        {
          method: "POST",
          body: JSON.stringify({
            goal: goal.trim(),
            include_knowledge: includeKnowledge,
            collection_id: collectionId || null,
            model_id: modelId || null,
            date_from: dateFrom || null,
            date_to: dateTo || null,
          }),
        }
      );
      setLatestRun(result);
      toast.success(
        `${activeAgent.name} completed (${result.proposed_actions.length} staged action${
          result.proposed_actions.length === 1 ? "" : "s"
        })`
      );
      reload();
    } catch (err) {
      setRunError(
        err instanceof ApiClientError
          ? err.message
          : "Agent execution failed unexpectedly."
      );
    } finally {
      setRunning(false);
    }
  }

  async function handleProposalDecision(
    actionId: string,
    decision: "approve" | "reject"
  ) {
    setActionBusyId(actionId);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/ai/actions/${actionId}/${decision}`,
        {
          method: "POST",
          body: JSON.stringify({}),
        }
      );
      toast.success(
        decision === "approve"
          ? "Proposed action approved and executed."
          : "Proposed action rejected."
      );
      reload();
      if (latestRun) {
        const updatedRuns = await apiFetch<AIAgentRunRead[]>(
          `/api/v1/organizations/${orgId}/ai/agent-runs`
        );
        const matched = updatedRuns.find((r) => r.id === latestRun.id);
        if (matched) setLatestRun(matched);
      }
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : `Failed to ${decision} action.`
      );
    } finally {
      setActionBusyId(null);
    }
  }

  const filteredTools = data.tools.filter((tool) => {
    const q = toolSearch.trim().toLowerCase();
    const matchesQuery =
      !q ||
      tool.name.toLowerCase().includes(q) ||
      tool.tool_id.toLowerCase().includes(q) ||
      tool.description.toLowerCase().includes(q);
    const matchesRisk = !toolRiskFilter || tool.risk_level === toolRiskFilter;
    return matchesQuery && matchesRisk;
  });

  const runColumns: TableColumn<AIAgentRunRead>[] = [
    {
      key: "agent",
      header: "Agent",
      render: (run) => (
        <div>
          <p className="font-semibold text-[var(--nbos-ink-primary)]">
            {agents.find((a) => a.agent_code === run.agent_code)?.name ?? run.agent_code}
          </p>
          <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {run.agent_code}
          </p>
        </div>
      ),
    },
    {
      key: "goal",
      header: "Goal",
      render: (run) => (
        <span className="line-clamp-2 max-w-xs text-xs text-[var(--nbos-ink-secondary)]">
          {run.goal}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (run) => (
        <Badge tone={getStatusBadgeTone(run.status)}>{run.status}</Badge>
      ),
    },
    {
      key: "model",
      header: "Provider / Model",
      render: (run) => (
        <span className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
          {run.provider || "-"} · {run.model || "-"}
        </span>
      ),
    },
    {
      key: "tokens",
      header: "Tokens / Latency",
      align: "right",
      render: (run) => (
        <span className="nbos-mono text-xs text-[var(--nbos-ink-secondary)]">
          {run.total_tokens} · {run.latency_ms}ms
        </span>
      ),
    },
    {
      key: "created",
      header: "Executed",
      render: (run) => (
        <span className="text-xs text-[var(--nbos-ink-muted)]">
          {formatDisplayDateTime(run.created_at)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (run) => (
        <Button size="sm" variant="secondary" onClick={() => setInspectedRun(run)}>
          Inspect
        </Button>
      ),
    },
  ];

  const toolColumns: TableColumn<AIToolSpecRead>[] = [
    {
      key: "name",
      header: "Tool",
      render: (tool) => (
        <div>
          <p className="font-semibold text-[var(--nbos-ink-primary)]">{tool.name}</p>
          <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {tool.tool_id}
          </p>
        </div>
      ),
    },
    {
      key: "description",
      header: "Capability",
      render: (tool) => (
        <span className="line-clamp-2 max-w-sm text-xs text-[var(--nbos-ink-secondary)]">
          {tool.description}
        </span>
      ),
    },
    {
      key: "risk",
      header: "Risk Tier",
      render: (tool) => (
        <Badge tone={getRiskTone(tool.risk_level)}>
          {formatRiskLabel(tool.risk_level)}
        </Badge>
      ),
    },
    {
      key: "rbac",
      header: "Authorization",
      render: (tool) => (
        <div className="space-y-1 text-xs">
          <p className="nbos-mono text-[var(--nbos-ink-secondary)]">
            {tool.required_permission}
          </p>
          <p className="text-[11px] text-[var(--nbos-ink-muted)]">
            {tool.requires_approval ? "Human approval required" : "Read execution"}
          </p>
        </div>
      ),
    },
    {
      key: "caller",
      header: "Your Access",
      render: (tool) => (
        <Badge tone={tool.allowed_for_caller ? "success" : "neutral"}>
          {tool.allowed_for_caller ? "Authorized" : "Restricted"}
        </Badge>
      ),
    },
    {
      key: "schema",
      header: "",
      align: "right",
      render: (tool) => (
        <Button size="sm" variant="ghost" onClick={() => setInspectedTool(tool)}>
          Schema
        </Button>
      ),
    },
  ];

  const displayedRun = latestRun ?? data.runs[0] ?? null;

  return (
    <AppShell
      title="AI Agents & Tool Registry"
      subtitle="Bounded specialist agents, internal business tools, and human-approved staged execution."
    >
      <div className="space-y-6">
        <AISubNav />

        {loading && <LoadingState label="Loading specialist agents and tool catalog..." />}
        {error && !loading && <ErrorState message={error} onRetry={reload} />}

        {!loading && !error && (
          <>
            {data.status && !data.status.configured && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-warning-border)] bg-[var(--nbos-warning-tint)] p-4"
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--nbos-warning)]"
                  />
                  <div>
                    <p className="text-sm font-semibold text-[var(--nbos-ink-primary)]">
                      AI provider not configured on the server
                    </p>
                    <p className="text-xs text-[var(--nbos-ink-secondary)]">
                      {data.status.message ||
                        "Specialist agent runs return HTTP 503 until a server-side Gemini or OpenAI credential is enabled. You can still inspect permitted agents, past traces, and tool schemas."}
                    </p>
                  </div>
                </div>
                <Link
                  href="/app/ai/usage"
                  className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline"
                >
                  View provider &amp; model configuration
                </Link>
              </div>
            )}

            <MetricStrip
              items={[
                {
                  label: "Specialist Agents",
                  value: agents.length,
                  hint: `${permittedAgentsCount} permitted for your role`,
                },
                {
                  label: "Internal Tools",
                  value: data.tools.length,
                  tone: "accent",
                  hint: `${permittedToolsCount} authorized for caller`,
                },
                {
                  label: "Recorded Runs",
                  value: data.runs.length,
                  hint: "Tenant-isolated execution traces",
                },
                {
                  label: "Pending Approvals",
                  value: pendingProposalCount,
                  tone: pendingProposalCount > 0 ? "warning" : "default",
                  hint: "Payload-hashed staged mutations",
                },
              ]}
            />

            <SectionTabs
              value={tab}
              onChange={setTab}
              ariaLabel="AI Agents & Tools sections"
              tabs={[
                { code: "agents", label: "Specialist Agents", count: agents.length },
                { code: "runs", label: "Execution History", count: data.runs.length },
                { code: "tools", label: "Internal Tool Registry", count: data.tools.length },
              ]}
            />

            {tab === "agents" && (
              <div className="grid gap-6 lg:grid-cols-[1.05fr_1fr]">
                <div className="space-y-4">
                  {agents.length === 0 ? (
                    <EmptyState
                      title="No specialist agents registered"
                      description="Check server configuration and module enablement."
                    />
                  ) : (
                    agents.map((agent) => {
                      const selected = activeAgent?.agent_code === agent.agent_code;
                      return (
                        <div
                          key={agent.agent_code}
                          className={`rounded-[var(--nbos-radius-md)] border bg-[var(--nbos-surface-1)] p-4 shadow-[var(--nbos-shadow-card)] transition-colors ${
                            selected
                              ? "border-[var(--nbos-accent)] ring-1 ring-[var(--nbos-accent)]/30"
                              : "border-[var(--nbos-border-subtle)]"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <Bot
                                  aria-hidden="true"
                                  className="h-4 w-4 text-[var(--nbos-accent)]"
                                />
                                <h3 className="text-sm font-bold text-[var(--nbos-ink-primary)]">
                                  {agent.name}
                                </h3>
                                <Badge
                                  tone={
                                    agent.mode === "read_only" ? "info" : "warning"
                                  }
                                >
                                  {agent.mode === "read_only"
                                    ? "Read-only"
                                    : "Staged writes"}
                                </Badge>
                                <Badge
                                  tone={agent.caller_authorized ? "success" : "danger"}
                                >
                                  {agent.caller_authorized
                                    ? "Permitted"
                                    : "Restricted"}
                                </Badge>
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                                {agent.description}
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant={selected ? "primary" : "secondary"}
                              onClick={() => {
                                setSelectedAgentCode(agent.agent_code);
                                setRunError(null);
                              }}
                            >
                              {selected ? "Selected" : "Select"}
                            </Button>
                          </div>

                          <div className="mt-3 flex flex-wrap items-center gap-1.5">
                            {agent.allowed_tools.map((tid) => (
                              <span
                                key={tid}
                                className="nbos-mono rounded bg-[var(--nbos-surface-2)] px-2 py-0.5 text-[11px] text-[var(--nbos-ink-secondary)]"
                              >
                                {tid}
                              </span>
                            ))}
                          </div>

                          <p className="mt-2.5 text-[11px] text-[var(--nbos-ink-muted)]">
                            Permission: <span className="nbos-mono">{agent.required_permission}</span>
                            {" · "}Modules: {agent.required_modules.join(", ") || "none"}
                            {" · "}Limits: {agent.max_steps} step / {agent.timeout_seconds}s timeout
                          </p>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="space-y-6">
                  <PagePanel
                    title={
                      activeAgent
                        ? `Run ${activeAgent.name}`
                        : "Select a specialist agent"
                    }
                    subtitle={
                      activeAgent
                        ? activeAgent.supports_write_proposals
                          ? "Bounded execution: write proposals require explicit approval before mutating business records."
                          : "Read-only financial or intelligence boundary — never executes write actions."
                        : undefined
                    }
                  >
                    {activeAgent ? (
                      <form onSubmit={handleRunAgent} className="space-y-4">
                        {!activeAgent.caller_authorized && (
                          <div
                            role="alert"
                            className="flex items-start gap-2.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-danger-border)] bg-[var(--nbos-danger-tint)] p-3 text-xs text-[var(--nbos-danger)]"
                          >
                            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>
                              Your role lacks <span className="nbos-mono">{activeAgent.required_permission}</span>{" "}
                              or a required module ({activeAgent.required_modules.join(", ")}) is disabled.
                            </span>
                          </div>
                        )}

                        <FormField
                          label="Goal / Question"
                          htmlFor="agent-goal"
                          required
                          hint="Be specific about customers, projects, overdue work, or dates."
                        >
                          <Textarea
                            id="agent-goal"
                            rows={4}
                            value={goal}
                            onChange={(e) => setGoal(e.target.value)}
                            placeholder={`Ask ${activeAgent.name} to analyze authorized business records...`}
                          />
                        </FormField>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <FormField label="Model" htmlFor="agent-model">
                            <Select
                              id="agent-model"
                              value={modelId}
                              onChange={(e) => setModelId(e.target.value)}
                            >
                              <option value="">Organization default model</option>
                              {chatModels.map((m) => (
                                <option key={m.model_id} value={m.model_id}>
                                  {m.display_name} ({m.provider})
                                </option>
                              ))}
                            </Select>
                          </FormField>

                          <FormField label="Knowledge Collection" htmlFor="agent-col">
                            <Select
                              id="agent-col"
                              value={collectionId}
                              onChange={(e) => setCollectionId(e.target.value)}
                            >
                              <option value="">All authorized collections</option>
                              {data.collections.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </Select>
                          </FormField>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <FormField label="Date From" htmlFor="agent-date-from">
                            <Input
                              id="agent-date-from"
                              type="date"
                              value={dateFrom}
                              onChange={(e) => setDateFrom(e.target.value)}
                            />
                          </FormField>
                          <FormField label="Date To" htmlFor="agent-date-to">
                            <Input
                              id="agent-date-to"
                              type="date"
                              value={dateTo}
                              onChange={(e) => setDateTo(e.target.value)}
                            />
                          </FormField>
                        </div>

                        <Switch
                          checked={includeKnowledge}
                          onChange={setIncludeKnowledge}
                          label="Include RAG knowledge retrieval"
                          description="Ground agent responses in tenant-isolated internal knowledge chunks."
                        />

                        {runError && <ValidationMessage message={runError} tone="error" />}

                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <Button
                            type="submit"
                            loading={running}
                            disabled={
                              !activeAgent.caller_authorized ||
                              Boolean(data.status && !data.status.configured)
                            }
                          >
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                            Run {activeAgent.name}
                          </Button>
                        </div>
                      </form>
                    ) : null}
                  </PagePanel>

                  {displayedRun && (
                    <PagePanel
                      title="Latest Execution Trace"
                      subtitle={`${displayedRun.agent_code} · ${formatDisplayDateTime(
                        displayedRun.created_at
                      )}`}
                      action={
                        <Badge tone={getStatusBadgeTone(displayedRun.status)}>
                          {displayedRun.status}
                        </Badge>
                      }
                    >
                      <div className="space-y-4">
                        <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)]/50 p-3 text-sm leading-relaxed whitespace-pre-wrap text-[var(--nbos-ink-primary)]">
                          {displayedRun.summary || displayedRun.error_message || "No output recorded."}
                        </div>

                        {displayedRun.steps_json.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                              Execution Steps ({displayedRun.steps_json.length})
                            </p>
                            <ul className="space-y-1.5 text-xs">
                              {displayedRun.steps_json.map((step, i) => (
                                <li
                                  key={i}
                                  className="rounded border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-3 py-2 text-[var(--nbos-ink-secondary)]"
                                >
                                  <span className="nbos-mono font-semibold text-[var(--nbos-ink-primary)]">
                                    #{String(step.step ?? i + 1)} {String(step.name ?? step.phase ?? "")}
                                  </span>{" "}
                                  — {JSON.stringify(step)}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {displayedRun.proposed_actions.length > 0 && (
                          <div className="space-y-2">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                              Staged Action Proposals ({displayedRun.proposed_actions.length})
                            </p>
                            {displayedRun.proposed_actions.map((prop) => (
                              <div
                                key={prop.id}
                                className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-3"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="nbos-mono text-xs font-semibold text-[var(--nbos-ink-primary)]">
                                      {prop.action_type}
                                    </span>
                                    <Badge tone={getStatusBadgeTone(prop.status)}>
                                      {prop.status}
                                    </Badge>
                                    {prop.risk_level && (
                                      <Badge tone={getRiskTone(prop.risk_level)}>
                                        {formatRiskLabel(prop.risk_level)}
                                      </Badge>
                                    )}
                                  </div>
                                  {(prop.status === "pending" ||
                                    prop.status === "pending_approval") &&
                                    canApprove && (
                                    <div className="flex items-center gap-2">
                                      <Button
                                        size="sm"
                                        loading={actionBusyId === prop.id}
                                        onClick={() =>
                                          handleProposalDecision(prop.id, "approve")
                                        }
                                      >
                                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                        Approve &amp; execute
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        loading={actionBusyId === prop.id}
                                        onClick={() =>
                                          handleProposalDecision(prop.id, "reject")
                                        }
                                      >
                                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                        Reject
                                      </Button>
                                    </div>
                                  )}
                                </div>
                                {prop.preview_summary && (
                                  <p className="mt-1 text-xs font-medium text-[var(--nbos-ink-primary)]">
                                    {prop.preview_summary}
                                  </p>
                                )}
                                {prop.reason && (
                                  <p className="mt-1 text-xs text-[var(--nbos-ink-secondary)]">
                                    {prop.reason}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </PagePanel>
                  )}
                </div>
              </div>
            )}

            {tab === "runs" && (
              <DataTable
                columns={runColumns}
                rows={data.runs}
                rowKey={(r) => r.id}
                emptyTitle="No agent runs recorded"
                emptyDescription="Execute one of the specialist agents above when an AI provider key is configured."
              />
            )}

            {tab === "tools" && (
              <div className="space-y-4">
                <DataTableToolbar
                  searchValue={toolSearch}
                  onSearchChange={setToolSearch}
                  searchPlaceholder="Filter internal tools by ID or description..."
                  filters={
                    <Select
                      aria-label="Filter tools by risk tier"
                      value={toolRiskFilter}
                      onChange={(e) => setToolRiskFilter(e.target.value)}
                      className="w-48"
                    >
                      <option value="">All risk tiers</option>
                      <option value="read_only">Read-only</option>
                      <option value="low_risk_write">Low-risk write</option>
                      <option value="sensitive_write">Sensitive write</option>
                    </Select>
                  }
                  resultSummary={`${filteredTools.length} tools`}
                />
                <DataTable
                  columns={toolColumns}
                  rows={filteredTools}
                  rowKey={(t) => t.tool_id}
                  emptyTitle="No matching internal tools"
                  emptyDescription="Try clearing the search query or risk tier filter."
                />
              </div>
            )}
          </>
        )}
      </div>

      <Dialog
        open={Boolean(inspectedRun)}
        onClose={() => setInspectedRun(null)}
        title={
          inspectedRun ? `Agent Run: ${inspectedRun.agent_code}` : "Agent Run"
        }
        size="lg"
      >
        {inspectedRun && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={getStatusBadgeTone(inspectedRun.status)}>
                {inspectedRun.status}
              </Badge>
              <span className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
                {inspectedRun.provider || "-"} · {inspectedRun.model || "-"} ·{" "}
                {inspectedRun.total_tokens} tokens · {inspectedRun.latency_ms}ms
              </span>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                Goal
              </p>
              <p className="mt-1 text-sm text-[var(--nbos-ink-primary)]">
                {inspectedRun.goal}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                Summary
              </p>
              <p className="mt-1 rounded border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)]/50 p-3 whitespace-pre-wrap text-xs leading-relaxed text-[var(--nbos-ink-primary)]">
                {inspectedRun.summary || inspectedRun.error_message}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                Steps &amp; Trace
              </p>
              <pre className="mt-1 max-h-56 overflow-auto rounded border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-3 nbos-mono text-[11px] text-[var(--nbos-ink-secondary)]">
                {JSON.stringify(inspectedRun.steps_json, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        open={Boolean(inspectedTool)}
        onClose={() => setInspectedTool(null)}
        title={inspectedTool ? `Tool Contract: ${inspectedTool.name}` : "Tool Contract"}
        size="lg"
      >
        {inspectedTool && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Wrench className="h-4 w-4 text-[var(--nbos-accent)]" aria-hidden="true" />
              <span className="nbos-mono text-xs font-semibold text-[var(--nbos-ink-primary)]">
                {inspectedTool.tool_id}
              </span>
              <Badge tone={getRiskTone(inspectedTool.risk_level)}>
                {formatRiskLabel(inspectedTool.risk_level)}
              </Badge>
              <Badge tone={inspectedTool.allowed_for_caller ? "success" : "neutral"}>
                {inspectedTool.allowed_for_caller ? "Authorized" : "Restricted"}
              </Badge>
            </div>
            <p className="text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
              {inspectedTool.description}
            </p>
            <div className="flex flex-wrap gap-4 text-xs text-[var(--nbos-ink-muted)]">
              <span>
                <ShieldCheck className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                Permission: <span className="nbos-mono">{inspectedTool.required_permission}</span>
              </span>
              <span>
                Modules: {inspectedTool.required_modules.join(", ") || "none"}
              </span>
              <span>
                Idempotent: {inspectedTool.idempotent ? "Yes" : "No"}
              </span>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                Input JSON Schema
              </p>
              <pre className="mt-1 max-h-72 overflow-auto rounded border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-3 nbos-mono text-[11px] text-[var(--nbos-ink-secondary)]">
                {JSON.stringify(inspectedTool.input_schema, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Dialog>
    </AppShell>
  );
}
