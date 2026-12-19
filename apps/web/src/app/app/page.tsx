"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Briefcase,
  CheckSquare,
  FolderKanban,
  Layers,
  Plus,
} from "lucide-react";
import {
  BusinessActivityFeedPanel,
  ModuleTopologyPanel,
  PlatformReadinessSpotlight,
} from "@/components/dashboard/activity-and-readiness";
import { AttentionCenter } from "@/components/dashboard/attention-center";
import {
  computeDatePreset,
  getTimeGreeting,
  hasAnyDashboardMetrics,
  resolveDashboardLens,
  type DatePresetKey,
} from "@/components/dashboard/dashboard-utils";
import {
  CrmOverviewPanel,
  FinanceOverviewPanel,
  ProjectsOverviewPanel,
  TasksOverviewPanel,
} from "@/components/dashboard/module-panels";
import { AppShell } from "@/components/shell/app-shell";
import {
  QuickCreateModal,
  WORKSPACE_MUTATED_EVENT,
  type QuickCreateKind,
} from "@/components/shell/quick-create-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, ValidationMessage } from "@/components/ui/form-field";
import { TintedMetricCard } from "@/components/ui/metric-card";
import { SkeletonCard } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/state-view";
import { AreaTrendChart } from "@/components/ui/trend-chart";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatWorkspaceDate, useUserPreferences } from "@/lib/preferences-context";
import type {
  AIProviderStatusRead,
  DashboardSummaryRead,
  IntegrationRead,
  ModuleRead,
  OrganizationRead,
} from "@/lib/types";
import { useAsyncResource } from "@/lib/use-async-resource";

interface OverviewData {
  org: OrganizationRead | null;
  modules: ModuleRead[];
  summary: DashboardSummaryRead | null;
  aiStatus: AIProviderStatusRead | null;
  integrations: IntegrationRead[];
}

const INITIAL_OVERVIEW: OverviewData = {
  org: null,
  modules: [],
  summary: null,
  aiStatus: null,
  integrations: [],
};

export default function WorkspaceOverviewPage() {
  const { user, activeMembership, hasPermission, isModuleEnabled } = useAuth();
  const { prefs } = useUserPreferences();
  const orgId = activeMembership?.organization_id;

  const [preset, setPreset] = useState<DatePresetKey>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [quickCreate, setQuickCreate] = useState<QuickCreateKind | null>(null);

  const canReadModules = hasPermission("modules.read");
  const canReadIntegrations = hasPermission("integrations.read");
  const canUseAi = isModuleEnabled("ai_assistant") && hasPermission("ai.use");
  const isDateRangeInvalid = Boolean(dateFrom && dateTo && dateFrom > dateTo);

  const { data, loading, error, reload } = useAsyncResource<OverviewData>(
    async () => {
      if (!orgId) return INITIAL_OVERVIEW;
      const summaryQs = new URLSearchParams();
      if (dateFrom) summaryQs.set("date_from", dateFrom);
      if (dateTo) summaryQs.set("date_to", dateTo);
      const summarySuffix = summaryQs.toString()
        ? `?${summaryQs.toString()}`
        : "";

      const [orgData, summaryData] = await Promise.all([
        apiFetch<OrganizationRead>(`/api/v1/organizations/${orgId}`),
        apiFetch<DashboardSummaryRead>(
          `/api/v1/organizations/${orgId}/dashboard/summary${summarySuffix}`
        ),
      ]);

      const [modData, intData, aiData] = await Promise.all([
        canReadModules
          ? apiFetch<ModuleRead[]>(`/api/v1/organizations/${orgId}/modules`)
          : Promise.resolve<ModuleRead[]>([]),
        canReadIntegrations
          ? apiFetch<IntegrationRead[]>(
              `/api/v1/organizations/${orgId}/integrations`
            )
          : Promise.resolve<IntegrationRead[]>([]),
        canUseAi
          ? apiFetch<AIProviderStatusRead>(
              `/api/v1/organizations/${orgId}/ai/status`
            )
          : Promise.resolve<AIProviderStatusRead | null>(null),
      ]);

      return {
        org: orgData,
        modules: Array.isArray(modData) ? modData : [],
        summary: summaryData,
        integrations: Array.isArray(intData) ? intData : [],
        aiStatus: aiData,
      };
    },
    INITIAL_OVERVIEW,
    Boolean(orgId) && !isDateRangeInvalid,
    [orgId, dateFrom, dateTo, isDateRangeInvalid, canReadModules, canReadIntegrations, canUseAi]
  );

  // Refresh dashboard automatically if an entity is created via Command Palette
  useEffect(() => {
    const onMutated = () => reload();
    window.addEventListener(WORKSPACE_MUTATED_EVENT, onMutated);
    return () => window.removeEventListener(WORKSPACE_MUTATED_EVENT, onMutated);
  }, [reload]);

  const { org, modules, summary, aiStatus, integrations } = data;
  const currency = org?.currency ?? "USD";
  const lensInfo = useMemo(
    () => resolveDashboardLens({ hasPermission, isModuleEnabled }),
    [hasPermission, isModuleEnabled]
  );

  const hasAnyMetrics = hasAnyDashboardMetrics(summary);
  const attentionItems = summary?.attention_items ?? [];
  const recentActivity = summary?.recent_activity ?? [];

  const financeTrendPoints = (summary?.finance?.monthly_trends ?? []).map(
    (m) => ({
      label: m.month,
      value: Number(m.income),
      secondaryValue: Number(m.expense),
      displayValue: `${currency} ${m.income}`,
      secondaryDisplay: `${currency} ${m.expense}`,
    })
  );

  const activeModulesCount = modules.filter((m) => m.enabled).length;

  const applyPreset = (next: DatePresetKey) => {
    setPreset(next);
    const range = computeDatePreset(next);
    setDateFrom(range.dateFrom);
    setDateTo(range.dateTo);
  };

  const quickActions = [
    isModuleEnabled("tasks") && hasPermission("tasks.write")
      ? {
          id: "qa-task",
          label: "New task",
          kind: "task" as QuickCreateKind,
        }
      : null,
    isModuleEnabled("crm") && hasPermission("crm.write")
      ? {
          id: "qa-lead",
          label: "Add lead",
          kind: "lead" as QuickCreateKind,
        }
      : null,
    isModuleEnabled("projects") && hasPermission("projects.write")
      ? {
          id: "qa-project",
          label: "New project",
          kind: "project" as QuickCreateKind,
        }
      : null,
    isModuleEnabled("finance") && hasPermission("finance.write")
      ? {
          id: "qa-expense",
          label: "Record transaction",
          kind: "expense" as QuickCreateKind,
        }
      : null,
  ].filter((x): x is { id: string; label: string; kind: QuickCreateKind } =>
    Boolean(x)
  );

  const greeting = getTimeGreeting(user?.full_name ?? "");
  const todayFormatted = formatWorkspaceDate(new Date(), prefs.dateFormat);

  return (
    <AppShell
      title="Overview"
      subtitle={`${greeting} ${lensInfo.description}`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Reporting period presets"
            className="inline-flex rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-0.5"
          >
            {(
              [
                { key: "all", label: "All" },
                { key: "30d", label: "30d" },
                { key: "month", label: "Month" },
                { key: "qtd", label: "QTD" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => applyPreset(opt.key)}
                className={`nbos-focusable rounded-[var(--nbos-radius-xs)] px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  preset === opt.key && !dateFrom && opt.key === "all"
                    ? "bg-[var(--nbos-selected-bg)] text-[var(--nbos-accent)]"
                    : preset === opt.key && opt.key !== "all"
                      ? "bg-[var(--nbos-selected-bg)] text-[var(--nbos-accent)]"
                      : "text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-hover-bg)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 items-center gap-2 sm:flex">
            <div className="min-w-0 sm:w-36">
              <Input
                aria-label="Dashboard start date"
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setPreset("all");
                  setDateFrom(e.target.value);
                }}
                className="h-8 text-xs"
              />
            </div>
            <div className="min-w-0 sm:w-36">
              <Input
                aria-label="Dashboard end date"
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setPreset("all");
                  setDateTo(e.target.value);
                }}
                className="h-8 text-xs"
              />
            </div>
          </div>

          {(dateFrom || dateTo) && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => applyPreset("all")}
            >
              Clear dates
            </Button>
          )}
        </div>
      }
    >
      {isDateRangeInvalid && (
        <div className="mb-4 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-danger)]/30 bg-[var(--nbos-danger-tint)] px-3.5 py-2.5">
          <ValidationMessage message="Dashboard end date must be on or after the start date." />
        </div>
      )}
      {loading && !org ? (
        <div className="space-y-6" role="status" aria-label="Loading executive dashboard">
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <SkeletonCard lines={6} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:col-span-5">
              <SkeletonCard lines={3} />
              <SkeletonCard lines={3} />
              <SkeletonCard lines={3} />
              <SkeletonCard lines={3} />
            </div>
          </div>
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <SkeletonCard lines={5} />
            </div>
            <div className="lg:col-span-5">
              <SkeletonCard lines={5} />
            </div>
          </div>
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <div className="space-y-6">
          {/* Context & Quick Actions Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-4 py-3 shadow-[var(--nbos-shadow-xs)]">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge tone="accent">{lensInfo.label}</Badge>
              <span className="font-semibold text-[var(--nbos-ink-primary)]">
                {org?.name}
              </span>
              <span className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                {currency} · {todayFormatted}
                {dateFrom || dateTo
                  ? ` · Filtered ${dateFrom || "…"} to ${dateTo || "…"}`
                  : ""}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {quickActions.map((qa) => (
                <Button
                  key={qa.id}
                  size="sm"
                  variant="secondary"
                  onClick={() => setQuickCreate(qa.kind)}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {qa.label}
                </Button>
              ))}
              {isModuleEnabled("finance") && hasPermission("finance.write") && (
                <Link
                  href="/app/finance?create=invoice"
                  className="nbos-focusable inline-flex h-8 items-center gap-1 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-3 text-xs font-semibold text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-hover-bg)]"
                >
                  New invoice
                </Link>
              )}
            </div>
          </div>

          {/* Row 1: Primary Role-Aware Spotlight + Curated KPI Cards */}
          {!hasAnyMetrics ? (
            <EmptyState
              title="No active business modules accessible"
              description="Either modules are disabled for this organization or your active role does not hold module read permissions."
              action={
                hasPermission("modules.configure") ? (
                  <Link
                    href="/app/modules"
                    className="inline-flex h-9 items-center rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-accent)] px-4 text-xs font-semibold text-[var(--nbos-accent-contrast)]"
                  >
                    Configure modules
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Primary Operational Spotlight */}
              <div className="min-w-0 lg:col-span-7">
                {summary?.finance ? (
                  <section className="flex h-full flex-col justify-between rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-tint-ice-border)] bg-[var(--nbos-tint-ice)] p-5 sm:p-6">
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                            Finance Summary
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-baseline gap-3">
                            <p className="nbos-num text-3xl font-extrabold tracking-[-0.03em] text-[var(--nbos-ink-primary)]">
                              {currency} {summary.finance.cash_received}
                            </p>
                            <span className="text-xs font-semibold text-[var(--nbos-success)]">
                              Cash Received
                            </span>
                          </div>
                        </div>

                        <Link
                          href="/app/finance"
                          className="inline-flex items-center gap-1 rounded-full bg-[var(--nbos-surface-1)] px-3 py-1.5 text-xs font-semibold text-[var(--nbos-accent)] shadow-[0_1px_2px_rgba(17,19,24,0.06)] hover:underline"
                        >
                          Open Finance
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>

                      <div className="mt-4">
                        <AreaTrendChart
                          points={financeTrendPoints}
                          primaryLabel="Income"
                          secondaryLabel="Expense"
                          emptyLabel="No monthly ledger transactions recorded in this range yet."
                        />
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--nbos-tint-ice-border)] pt-4 text-xs sm:grid-cols-4">
                      <div>
                        <span className="text-[var(--nbos-ink-muted)]">
                          Total Invoiced
                        </span>
                        <p className="nbos-mono mt-0.5 font-bold text-[var(--nbos-ink-primary)]">
                          {currency} {summary.finance.total_invoiced}
                        </p>
                      </div>
                      <div>
                        <span className="text-[var(--nbos-ink-muted)]">
                          Outstanding
                        </span>
                        <p className="nbos-mono mt-0.5 font-bold text-[var(--nbos-warning)]">
                          {currency} {summary.finance.outstanding_balance}
                        </p>
                        <p className="text-[10px] text-[var(--nbos-ink-muted)]">
                          {summary.finance.overdue_invoices_count} overdue
                        </p>
                      </div>
                      <div>
                        <span className="text-[var(--nbos-ink-muted)]">
                          Total Expenses
                        </span>
                        <p className="nbos-mono mt-0.5 font-bold text-[var(--nbos-ink-primary)]">
                          {currency} {summary.finance.total_expenses}
                        </p>
                      </div>
                      <div>
                        <span className="text-[var(--nbos-ink-muted)]">
                          Net Operating
                        </span>
                        <p className="nbos-mono mt-0.5 font-bold text-[var(--nbos-ink-primary)]">
                          {currency} {summary.finance.net_operating_difference}
                        </p>
                      </div>
                    </div>
                  </section>
                ) : summary?.crm ? (
                  <section className="flex h-full flex-col justify-between rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-tint-ice-border)] bg-[var(--nbos-tint-ice)] p-5 sm:p-6">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                            CRM Pipeline
                          </p>
                          <p className="nbos-num mt-1.5 text-3xl font-extrabold tracking-[-0.03em] text-[var(--nbos-ink-primary)]">
                            {currency} {summary.crm.open_pipeline_value}
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--nbos-ink-secondary)]">
                            {summary.crm.open_deals_count} active deals ·{" "}
                            {summary.crm.total_leads} total leads
                          </p>
                        </div>
                        <Link
                          href="/app/crm"
                          className="inline-flex items-center gap-1 rounded-full bg-[var(--nbos-surface-1)] px-3 py-1.5 text-xs font-semibold text-[var(--nbos-accent)] hover:underline"
                        >
                          Open CRM
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>

                      <div className="mt-5 space-y-2">
                        {summary.crm.stages.length === 0 ? (
                          <p className="text-xs text-[var(--nbos-ink-muted)]">
                            No pipeline stages populated yet.
                          </p>
                        ) : (
                          summary.crm.stages.map((st) => (
                            <div
                              key={st.stage_id}
                              className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-surface-1)]/75 px-3 py-2 text-xs"
                            >
                              <span className="font-semibold text-[var(--nbos-ink-primary)]">
                                {st.stage_name} ({st.deal_count})
                              </span>
                              <span className="nbos-mono font-medium text-[var(--nbos-ink-secondary)]">
                                {currency} {st.total_value}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--nbos-tint-ice-border)] pt-4 text-xs">
                      <div>
                        <span className="text-[var(--nbos-ink-muted)]">
                          Won Deals Value
                        </span>
                        <p className="nbos-mono mt-0.5 font-bold text-[var(--nbos-success)]">
                          {currency} {summary.crm.won_deals_value}
                        </p>
                      </div>
                      <div>
                        <span className="text-[var(--nbos-ink-muted)]">
                          Converted Leads
                        </span>
                        <p className="nbos-mono mt-0.5 font-bold">
                          {summary.crm.converted_leads} / {summary.crm.total_leads}
                        </p>
                      </div>
                    </div>
                  </section>
                ) : (
                  <section className="flex h-full flex-col justify-between rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-tint-ice-border)] bg-[var(--nbos-tint-ice)] p-6">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                        Workspace Summary
                      </p>
                      <p className="mt-2 text-2xl font-extrabold text-[var(--nbos-ink-primary)]">
                        {org?.name}
                      </p>
                      <p className="mt-1 text-xs text-[var(--nbos-ink-secondary)]">
                        Active role: {activeMembership?.role_name ?? "Member"} ·{" "}
                        {activeModulesCount} enabled modules.
                      </p>
                    </div>
                    {summary?.tasks && (
                      <div className="mt-5 grid grid-cols-3 gap-3 border-t border-[var(--nbos-tint-ice-border)] pt-4 text-xs">
                        <div>
                          <span className="text-[var(--nbos-ink-muted)]">
                            Assigned to me
                          </span>
                          <p className="nbos-num mt-0.5 text-lg font-bold">
                            {summary.tasks.my_open_count}
                          </p>
                        </div>
                        <div>
                          <span className="text-[var(--nbos-ink-muted)]">
                            Due today
                          </span>
                          <p className="nbos-num mt-0.5 text-lg font-bold text-[var(--nbos-accent)]">
                            {summary.tasks.my_due_today_count ?? 0}
                          </p>
                        </div>
                        <div>
                          <span className="text-[var(--nbos-ink-muted)]">
                            Overdue
                          </span>
                          <p className="nbos-num mt-0.5 text-lg font-bold text-[var(--nbos-danger)]">
                            {summary.tasks.counts.overdue}
                          </p>
                        </div>
                      </div>
                    )}
                  </section>
                )}
              </div>

              {/* Right Curated Tinted Summary Cards */}
              <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:col-span-5">
                {summary?.crm && summary?.finance && (
                  <TintedMetricCard
                    tint="slate"
                    label="CRM Pipeline"
                    value={`${currency} ${summary.crm.open_pipeline_value}`}
                    sublabel={`${summary.crm.open_deals_count} active deals · ${summary.crm.total_leads} leads`}
                    meta={`${summary.crm.won_deals_count} won`}
                    icon={
                      <Briefcase
                        className="h-4 w-4 text-[var(--nbos-accent)]"
                        aria-hidden="true"
                      />
                    }
                    href="/app/crm"
                  />
                )}

                {summary?.projects && (
                  <TintedMetricCard
                    tint="sage"
                    label="Projects Delivery"
                    value={`${summary.projects.active_projects} / ${summary.projects.total_projects}`}
                    sublabel={`${summary.projects.average_progress_percent}% avg progress`}
                    meta={
                      (summary.projects.delayed_projects_count ?? 0) > 0
                        ? `${summary.projects.delayed_projects_count} delayed`
                        : "On track"
                    }
                    icon={
                      <FolderKanban
                        className="h-4 w-4 text-[var(--nbos-success)]"
                        aria-hidden="true"
                      />
                    }
                    href="/app/projects"
                  />
                )}

                {summary?.tasks && (
                  <TintedMetricCard
                    tint="sand"
                    label="Tasks Assigned"
                    value={summary.tasks.my_open_count}
                    sublabel={`${summary.tasks.my_due_today_count ?? 0} due today · ${summary.tasks.counts.completed} done`}
                    meta={`${summary.tasks.counts.overdue} overdue`}
                    icon={
                      <CheckSquare
                        className="h-4 w-4 text-[var(--nbos-warning)]"
                        aria-hidden="true"
                      />
                    }
                    href="/app/tasks"
                  />
                )}

                {summary?.erp && (
                  <TintedMetricCard
                    tint="neutral"
                    label="ERP Core Operations"
                    value={`${currency} ${summary.erp.sales_total}`}
                    sublabel={`${summary.erp.products_count} items · ${summary.erp.customers_count} customers`}
                    meta={`${summary.erp.vendors_count} vendors`}
                    icon={
                      <Layers
                        className="h-4 w-4 text-[var(--nbos-ink-primary)]"
                        aria-hidden="true"
                      />
                    }
                    href="/app/erp"
                  />
                )}
              </div>
            </div>
          )}

          {/* Row 2: Attention & Action Center + Primary Role-Specific Operational Module */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-5">
              <AttentionCenter items={attentionItems} />
            </div>
            <div className="min-w-0 lg:col-span-7">
              {lensInfo.lens === "finance" && summary?.finance ? (
                <FinanceOverviewPanel
                  currency={currency}
                  summary={summary.finance}
                  highlights={summary.finance_highlights}
                />
              ) : lensInfo.lens === "sales" && summary?.crm ? (
                <CrmOverviewPanel
                  currency={currency}
                  analytics={summary.crm}
                  highlights={summary.crm_highlights}
                />
              ) : summary?.tasks ? (
                <TasksOverviewPanel
                  organizationId={orgId ?? ""}
                  summary={summary.tasks}
                  canWrite={hasPermission("tasks.write")}
                  onCreateTask={() => setQuickCreate("task")}
                  onMutated={reload}
                />
              ) : summary?.projects ? (
                <ProjectsOverviewPanel summary={summary.projects} />
              ) : (
                <BusinessActivityFeedPanel
                  activities={recentActivity}
                  canReadAudit={hasPermission("audit.read")}
                />
              )}
            </div>
          </div>

          {/* Row 3: Finance Receivables & Ledger (for Executives when Finance enabled) */}
          {lensInfo.lens !== "finance" && summary?.finance && (
            <FinanceOverviewPanel
              currency={currency}
              summary={summary.finance}
              highlights={summary.finance_highlights}
            />
          )}

          {/* Row 4: CRM & Projects Operational Breakdown */}
          {(summary?.projects || (summary?.crm && lensInfo.lens !== "sales")) && (
            <div className="grid gap-6 lg:grid-cols-12">
              {summary?.projects && (
                <div
                  className={
                    summary?.crm && lensInfo.lens !== "sales"
                      ? "min-w-0 lg:col-span-6"
                      : "min-w-0 lg:col-span-12"
                  }
                >
                  <ProjectsOverviewPanel summary={summary.projects} />
                </div>
              )}
              {summary?.crm && lensInfo.lens !== "sales" && (
                <div
                  className={
                    summary?.projects
                      ? "min-w-0 lg:col-span-6"
                      : "min-w-0 lg:col-span-12"
                  }
                >
                  <CrmOverviewPanel
                    currency={currency}
                    analytics={summary.crm}
                    highlights={summary.crm_highlights}
                  />
                </div>
              )}
            </div>
          )}

          {/* Row 5: Business Activity Feed + Platform & AI Readiness */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-7">
              <BusinessActivityFeedPanel
                activities={recentActivity}
                canReadAudit={hasPermission("audit.read")}
              />
            </div>
            <div className="min-w-0 lg:col-span-5">
              <PlatformReadinessSpotlight
                org={org}
                modules={modules}
                aiStatus={aiStatus}
                integrations={integrations}
                canReadIntegrations={canReadIntegrations}
                canConfigureModules={hasPermission("modules.configure")}
                canUseAi={canUseAi}
              />
            </div>
          </div>

          {/* Row 6: Module Availability & Connectors */}
          {modules.length > 0 && (
            <ModuleTopologyPanel
              modules={modules}
              integrations={integrations}
              canConfigureModules={hasPermission("modules.configure")}
              canReadIntegrations={canReadIntegrations}
              hasPermission={hasPermission}
            />
          )}
        </div>
      )}

      {orgId && (
        <QuickCreateModal
          kind={quickCreate}
          organizationId={orgId}
          currency={currency}
          defaultAssigneeUserId={user?.id}
          onClose={() => setQuickCreate(null)}
          onCreated={() => reload()}
        />
      )}
    </AppShell>
  );
}
