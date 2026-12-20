"use client";

import { useState, type FormEvent } from "react";
import { ModuleAccessGuard } from "@/components/modules/module-shared";
import { AISubNav } from "@/components/ai/ai-subnav";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { FormField, Input } from "@/components/ui/form-field";
import { MetricStrip } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { ModelRegistryPanel } from "@/components/ai/model-registry-panel";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { AreaTrendChart } from "@/components/ui/trend-chart";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  AIExecutionRead,
  AIModelConfigRead,
  AIUsageSummaryRead,
} from "@/lib/types";

interface UsageBundle {
  summary: AIUsageSummaryRead | null;
  executions: AIExecutionRead[];
  models: AIModelConfigRead[];
}

const INITIAL_USAGE: UsageBundle = { summary: null, executions: [], models: [] };

export default function AIUsagePage() {
  return (
    <ModuleAccessGuard
      moduleCode="ai_assistant"
      moduleName="AI Usage & Policies"
      permission="ai.usage.read"
      loadingLabel="Loading AI telemetry and quota policy..."
    >
      <AIUsageInner />
    </ModuleAccessGuard>
  );
}

function AIUsageInner() {
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;
  const canSetPolicy = hasPermission("ai.manage");
  const canManageModels = hasPermission("ai.manage");

  const [days, setDays] = useState(30);
  const [dailyDraft, setDailyDraft] = useState<string | null>(null);
  const [monthlyDraft, setMonthlyDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<UsageBundle>(
    async () => {
      const [summary, executions, models] = await Promise.all([
        apiFetch<AIUsageSummaryRead>(
          `/api/v1/organizations/${orgId}/ai/usage?days=${days}`
        ),
        apiFetch<AIExecutionRead[]>(
          `/api/v1/organizations/${orgId}/ai/executions`
        ),
        apiFetch<AIModelConfigRead[]>(
          `/api/v1/organizations/${orgId}/ai/models`
        ).catch(() => [] as AIModelConfigRead[]),
      ]);
      return {
        summary,
        executions,
        models: Array.isArray(models) ? models : [],
      };
    },
    INITIAL_USAGE,
    Boolean(orgId),
    [orgId, days]
  );

  const currentPolicy = data.summary?.policy;
  const dailyLimit =
    dailyDraft ??
    (currentPolicy?.daily_request_limit !== null &&
    currentPolicy?.daily_request_limit !== undefined
      ? String(currentPolicy.daily_request_limit)
      : "");
  const monthlyLimit =
    monthlyDraft ??
    (currentPolicy?.monthly_token_limit !== null &&
    currentPolicy?.monthly_token_limit !== undefined
      ? String(currentPolicy.monthly_token_limit)
      : "");

  const savePolicy = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/ai/policy`, {
        method: "PUT",
        body: JSON.stringify({
          daily_request_limit: dailyLimit.trim()
            ? Number(dailyLimit.trim())
            : null,
          monthly_token_limit: monthlyLimit.trim()
            ? Number(monthlyLimit.trim())
            : null,
        }),
      });
      setDailyDraft(null);
      setMonthlyDraft(null);
      await reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to save AI policy."
      );
    } finally {
      setBusy(false);
    }
  };

  const execColumns: TableColumn<AIExecutionRead>[] = [
    {
      key: "time",
      header: "Timestamp",
      render: (r) => (
        <span className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
          {new Date(r.created_at).toLocaleString()}
        </span>
      ),
    },
    {
      key: "feature",
      header: "Feature / Action",
      render: (r) => (
        <div>
          <p className="text-xs font-semibold">{r.request_type}</p>
          <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {r.action_type}
          </p>
        </div>
      ),
    },
    {
      key: "provider",
      header: "Provider",
      render: (r) => (
        <span className="nbos-mono text-xs">
          {r.provider}/{r.model}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => (
        <Badge tone={r.status === "success" ? "success" : "danger"}>
          {r.status}
        </Badge>
      ),
    },
    {
      key: "tokens",
      header: "Tokens / Latency",
      align: "right",
      render: (r) => (
        <span className="nbos-mono text-xs">
          {r.total_tokens} tok · {r.latency_ms}ms
        </span>
      ),
    },
  ];

  const s = data.summary;
  const dailyPoints = (s?.daily_series ?? []).map((d) => ({
    label: d.date,
    value: d.total_tokens,
    secondaryValue: d.requests,
    displayValue: `${d.total_tokens} tok`,
    secondaryDisplay: `${d.requests} req`,
  }));

  return (
    <AppShell
      title="AI Usage & Quota Governance"
      subtitle="Verified database telemetry for requests, token volume, failure rates, estimated costs, and tenant rate/token budgets."
      actions={
        <div className="flex gap-1.5">
          {[7, 30, 90].map((d) => (
            <Button
              key={d}
              size="sm"
              variant={days === d ? "primary" : "secondary"}
              onClick={() => setDays(d)}
            >
              {d}d
            </Button>
          ))}
        </div>
      }
    >
      <AISubNav />

      {(error || mutationError) && (
        <div className="mb-4">
          <ErrorState
            title="AI Usage notice"
            message={mutationError ?? error ?? "Unable to load AI usage"}
            onRetry={reload}
          />
        </div>
      )}

      {loading && !s ? (
        <LoadingState label="Loading recorded AI usage..." />
      ) : s ? (
        <div className="space-y-6">
          <MetricStrip
            columnsClass="sm:grid-cols-5"
            items={[
              {
                label: `Requests (${s.days}d)`,
                value: s.total_requests,
                hint: `${s.current_24h_requests} in last 24h`,
              },
              {
                label: `Total Tokens (${s.days}d)`,
                value: s.total_tokens,
                hint: `${s.total_input_tokens} in / ${s.total_output_tokens} out`,
              },
              {
                label: "Month-to-Date Tokens",
                value: s.current_month_tokens,
                hint: s.policy.monthly_token_limit
                  ? `Limit: ${s.policy.monthly_token_limit}`
                  : "No monthly cap configured",
              },
              {
                label: "Failure Rate",
                value: `${s.failure_rate_percent}%`,
                hint: `${s.failed_requests} failed of ${s.total_requests}`,
                tone: s.failed_requests > 0 ? "warning" : "default",
              },
              {
                label: "Estimated Cost",
                value: `$${Number(s.total_estimated_cost_usd).toFixed(4)}`,
                hint: "Known model tariffs only",
              },
            ]}
          />

          {dailyPoints.length > 0 && (
            <PagePanel title={`Daily Token & Request Telemetry (${s.days}d)`}>
              <AreaTrendChart
                points={dailyPoints}
                primaryLabel="Tokens"
                secondaryLabel="Requests"
              />
            </PagePanel>
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <PagePanel title="Breakdown by Provider & Feature">
                <div className="space-y-4 text-xs">
                  <div>
                    <p className="mb-1.5 text-[11px] font-semibold uppercase text-[var(--nbos-ink-muted)]">
                      By Provider
                    </p>
                    {s.by_provider.length === 0 ? (
                      <p className="text-[var(--nbos-ink-muted)]">No records.</p>
                    ) : (
                      <div className="divide-y divide-[var(--nbos-border-subtle)] rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)]">
                        {s.by_provider.map((row) => (
                          <div
                            key={row.key}
                            className="flex items-center justify-between px-3 py-2.5"
                          >
                            <span className="nbos-mono font-semibold">
                              {row.key}
                            </span>
                            <span className="nbos-mono">
                              {row.requests} req · {row.total_tokens} tok ·{" "}
                              {row.failed_requests} err
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <p className="mb-1.5 text-[11px] font-semibold uppercase text-[var(--nbos-ink-muted)]">
                      By Capability
                    </p>
                    {s.by_feature.length === 0 ? (
                      <p className="text-[var(--nbos-ink-muted)]">No records.</p>
                    ) : (
                      <div className="divide-y divide-[var(--nbos-border-subtle)] rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)]">
                        {s.by_feature.map((row) => (
                          <div
                            key={row.key}
                            className="flex items-center justify-between px-3 py-2.5"
                          >
                            <span className="font-semibold">{row.key}</span>
                            <span className="nbos-mono">
                              {row.requests} req · {row.total_tokens} tok
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </PagePanel>
            </div>

            <div className="lg:col-span-6">
              <PagePanel
                title="Organization Usage Limits"
                subtitle={`Active Limits — Daily: ${s.policy.daily_request_limit ?? "Unlimited"} · Monthly tokens: ${s.policy.monthly_token_limit ?? "Unlimited"}`}
              >
                {canSetPolicy ? (
                  <form onSubmit={savePolicy} className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <FormField
                        label="Daily Request Limit"
                        htmlFor="pol-daily"
                        hint="Leave blank for unlimited"
                      >
                        <Input
                          id="pol-daily"
                          type="number"
                          min="1"
                          value={dailyLimit}
                          onChange={(e) => setDailyDraft(e.target.value)}
                          placeholder={String(s.policy.daily_request_limit ?? "")}
                        />
                      </FormField>
                      <FormField
                        label="Monthly Token Budget"
                        htmlFor="pol-monthly"
                        hint="Leave blank for unlimited"
                      >
                        <Input
                          id="pol-monthly"
                          type="number"
                          min="100"
                          value={monthlyLimit}
                          onChange={(e) => setMonthlyDraft(e.target.value)}
                          placeholder={String(s.policy.monthly_token_limit ?? "")}
                        />
                      </FormField>
                    </div>
                    <Button type="submit" size="sm" loading={busy}>
                      Save usage policy
                    </Button>
                  </form>
                ) : (
                  <p className="text-xs text-[var(--nbos-ink-muted)]">
                    Requires <span className="nbos-mono">ai.manage</span> permission to adjust organization quota limits.
                  </p>
                )}
              </PagePanel>
            </div>
          </div>

          {(s.by_user && s.by_user.length > 0) ||
          typeof s.embedding_requests === "number" ? (
            <PagePanel
              title="Usage by User & Embedding Telemetry"
              subtitle={`Embedding requests: ${s.embedding_requests ?? 0} (${s.embedding_tokens ?? 0} tok) · Costed requests: ${s.cost_known_requests ?? 0}`}
            >
              {!s.by_user || s.by_user.length === 0 ? (
                <p className="text-xs text-[var(--nbos-ink-muted)]">
                  No per-user AI executions recorded in this window.
                </p>
              ) : (
                <div className="divide-y divide-[var(--nbos-border-subtle)] rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] text-xs">
                  {s.by_user.map((row) => (
                    <div
                      key={row.key}
                      className="flex items-center justify-between px-3 py-2.5"
                    >
                      <span className="font-semibold text-[var(--nbos-ink-primary)]">
                        {row.key}
                      </span>
                      <span className="nbos-mono text-[var(--nbos-ink-secondary)]">
                        {row.requests} req · {row.total_tokens} tok · {row.failed_requests} err · $
                        {Number(row.estimated_cost_usd).toFixed(4)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </PagePanel>
          ) : null}

          {orgId && (
            <ModelRegistryPanel
              orgId={orgId}
              models={data.models}
              canManage={canManageModels}
              onUpdated={reload}
            />
          )}

          <section className="space-y-3">
            <h2 className="text-sm font-bold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
              Recent Execution Ledger ({data.executions.length})
            </h2>
            <DataTable
              columns={execColumns}
              rows={data.executions}
              rowKey={(r) => r.id}
              emptyTitle="No AI executions recorded"
              emptyDescription="Chat queries, embeddings, and executed actions are logged automatically."
            />
          </section>
        </div>
      ) : null}
    </AppShell>
  );
}
