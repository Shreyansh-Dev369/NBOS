"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowUpRight,
  Bot,
  Briefcase,
  CheckSquare,
  FolderKanban,
  Layers,
  Plug,
  Settings,
} from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { Input } from "@/components/ui/form-field";
import { TintedMetricCard } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { SectionTabs } from "@/components/ui/section-tabs";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { AreaTrendChart } from "@/components/ui/trend-chart";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  AIProviderStatusRead,
  AuditEventRead,
  DashboardSummaryRead,
  IntegrationRead,
  ModuleRead,
  NotificationRead,
  OrganizationRead,
  PaginatedResponse,
} from "@/lib/types";

interface OverviewData {
  org: OrganizationRead | null;
  modules: ModuleRead[];
  summary: DashboardSummaryRead | null;
  notifications: NotificationRead[];
  auditEvents: AuditEventRead[];
  aiStatus: AIProviderStatusRead | null;
  integrations: IntegrationRead[];
}

const INITIAL_OVERVIEW: OverviewData = {
  org: null,
  modules: [],
  summary: null,
  notifications: [],
  auditEvents: [],
  aiStatus: null,
  integrations: [],
};

const MODULE_ROUTE_MAP: Record<string, string> = {
  tasks: "/app/tasks",
  erp_core: "/app/erp",
  crm: "/app/crm",
  finance: "/app/finance",
  projects: "/app/projects",
  ai_assistant: "/app/ai",
};

export default function WorkspaceOverviewPage() {
  const { activeMembership, hasPermission, isModuleEnabled } = useAuth();
  const orgId = activeMembership?.organization_id;

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [activityTab, setActivityTab] = useState<"tasks" | "projects" | "audit">(
    "tasks"
  );

  const { data, loading, error, reload } = useAsyncResource<OverviewData>(
    async () => {
      if (!orgId) return INITIAL_OVERVIEW;
      const summaryQs = new URLSearchParams();
      if (dateFrom) summaryQs.set("date_from", dateFrom);
      if (dateTo) summaryQs.set("date_to", dateTo);
      const summarySuffix = summaryQs.toString()
        ? `?${summaryQs.toString()}`
        : "";

      const [orgData, modData, summaryData] = await Promise.all([
        apiFetch<OrganizationRead>(`/api/v1/organizations/${orgId}`),
        apiFetch<ModuleRead[]>(`/api/v1/organizations/${orgId}/modules`),
        apiFetch<DashboardSummaryRead>(
          `/api/v1/organizations/${orgId}/dashboard/summary${summarySuffix}`
        ),
      ]);
      const notifData = hasPermission("notifications.read")
        ? await apiFetch<NotificationRead[]>(
            `/api/v1/organizations/${orgId}/notifications`
          )
        : [];
      const auditData = hasPermission("audit.read")
        ? await apiFetch<PaginatedResponse<AuditEventRead>>(
            `/api/v1/organizations/${orgId}/audit-events?limit=6`
          )
        : { items: [] };
      const intData = hasPermission("integrations.read")
        ? await apiFetch<IntegrationRead[]>(
            `/api/v1/organizations/${orgId}/integrations`
          )
        : [];
      const aiData =
        isModuleEnabled("ai_assistant") && hasPermission("ai.use")
          ? await apiFetch<AIProviderStatusRead>(
              `/api/v1/organizations/${orgId}/ai/status`
            )
          : null;
      return {
        org: orgData,
        modules: modData,
        summary: summaryData,
        notifications: notifData.slice(0, 4),
        auditEvents: auditData.items,
        integrations: intData,
        aiStatus: aiData,
      };
    },
    INITIAL_OVERVIEW,
    Boolean(orgId),
    [orgId, dateFrom, dateTo]
  );

  const {
    org,
    modules,
    summary,
    notifications,
    auditEvents,
    aiStatus,
    integrations,
  } = data;
  const currency = org?.currency ?? "USD";

  const auditColumns: TableColumn<AuditEventRead>[] = [
    {
      key: "action",
      header: "Event",
      render: (ev) => (
        <span className="nbos-mono text-xs font-medium">{ev.action}</span>
      ),
    },
    {
      key: "entity",
      header: "Entity",
      render: (ev) => (
        <span className="text-xs text-[var(--nbos-ink-secondary)]">
          {ev.entity_type}
        </span>
      ),
    },
    {
      key: "outcome",
      header: "Outcome",
      render: (ev) => (
        <Badge tone={ev.outcome === "success" ? "success" : "danger"}>
          {ev.outcome}
        </Badge>
      ),
    },
    {
      key: "time",
      header: "Timestamp",
      align: "right",
      render: (ev) => (
        <span className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
          {new Date(ev.created_at).toLocaleString()}
        </span>
      ),
    },
  ];

  const hasAnyModuleMetrics = Boolean(
    summary &&
      (summary.tasks ||
        summary.crm ||
        summary.erp ||
        summary.finance ||
        summary.projects)
  );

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
  const connectedIntCount = integrations.filter(
    (i) => i.status !== "disconnected"
  ).length;

  const queueTabs = [
    ...(summary?.tasks
      ? [{ code: "tasks" as const, label: "Tasks Attention", count: summary.tasks.recent_tasks.length }]
      : []),
    ...(summary?.projects
      ? [{ code: "projects" as const, label: "Projects Delivery", count: summary.projects.recent_projects.length }]
      : []),
    ...(hasPermission("audit.read")
      ? [{ code: "audit" as const, label: "Recent Activity", count: auditEvents.length }]
      : []),
  ];

  const effectiveQueueTab = queueTabs.some((t) => t.code === activityTab)
    ? activityTab
    : (queueTabs[0]?.code ?? "tasks");

  return (
    <AppShell
      title="Overview"
      subtitle="Role-aware cross-module operations, database-backed metrics, and tenant governance."
      actions={
        <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
          <div className="min-w-0 sm:w-36">
            <Input
              aria-label="Dashboard start date"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-8 text-xs"
            />
          </div>
          <div className="min-w-0 sm:w-36">
            <Input
              aria-label="Dashboard end date"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-8 text-xs"
            />
          </div>
          {(dateFrom || dateTo) && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setDateFrom("");
                setDateTo("");
              }}
            >
              Clear dates
            </Button>
          )}
        </div>
      }
    >
      {loading && !org ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <div className="space-y-6">
          {/* Row 1: Primary Business Overview (Left) + Module Strip Cards (Right) */}
          {!hasAnyModuleMetrics ? (
            <PagePanel>
              <p className="text-xs text-[var(--nbos-ink-muted)]">
                No enabled operational modules are accessible for your current
                role yet.
              </p>
            </PagePanel>
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left Prominent Financial or Primary Operational Area */}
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
                          <ArrowUpRight className="h-3.5 w-3.5" />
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
                          <ArrowUpRight className="h-3.5 w-3.5" />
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
                  <section className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-tint-ice-border)] bg-[var(--nbos-tint-ice)] p-6">
                    <p className="text-xs font-bold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                      Workspace Summary
                    </p>
                    <p className="mt-2 text-xl font-extrabold text-[var(--nbos-ink-primary)]">
                      {org?.name}
                    </p>
                    <p className="mt-1 text-xs text-[var(--nbos-ink-secondary)]">
                      Active role: {activeMembership?.role_name ?? "Member"} ·{" "}
                      {activeModulesCount} enabled modules.
                    </p>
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
                    sublabel={`${summary.crm.open_deals_count} active deals`}
                    meta={`${summary.crm.won_deals_count} won`}
                    icon={<Briefcase className="h-4 w-4 text-[var(--nbos-accent)]" />}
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
                      summary.projects.overdue_tasks_count > 0
                        ? `${summary.projects.overdue_tasks_count} overdue`
                        : "On track"
                    }
                    icon={
                      <FolderKanban className="h-4 w-4 text-[var(--nbos-success)]" />
                    }
                    href="/app/projects"
                  />
                )}

                {summary?.tasks && (
                  <TintedMetricCard
                    tint="sand"
                    label="Tasks Attention"
                    value={summary.tasks.my_open_count}
                    sublabel={`${summary.tasks.counts.in_progress} in progress`}
                    meta={`${summary.tasks.counts.overdue} overdue`}
                    icon={
                      <CheckSquare className="h-4 w-4 text-[var(--nbos-warning)]" />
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
                    icon={<Layers className="h-4 w-4 text-[var(--nbos-ink-primary)]" />}
                    href="/app/erp"
                  />
                )}
              </div>
            </div>
          )}

          {/* Row 2: Operational Queue / Activity (Left) + Dark Graphite Intelligence Card (Right) */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left Operational Ledger */}
            <div className="min-w-0 lg:col-span-7">
              <PagePanel
                title="Operational Queue"
                subtitle="Live tasks, project progress, and recent audit activity."
                action={
                  queueTabs.length > 0 ? (
                    <SectionTabs
                      tabs={queueTabs}
                      value={effectiveQueueTab}
                      onChange={setActivityTab}
                      ariaLabel="Dashboard queue views"
                    />
                  ) : null
                }
              >
                {effectiveQueueTab === "tasks" && summary?.tasks ? (
                  summary.tasks.recent_tasks.length === 0 ? (
                    <p className="py-4 text-xs text-[var(--nbos-ink-muted)]">
                      No workspace tasks recorded yet.{" "}
                      <Link
                        href="/app/tasks"
                        className="font-semibold text-[var(--nbos-accent)] hover:underline"
                      >
                        Create a task →
                      </Link>
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--nbos-border-subtle)]">
                      {summary.tasks.recent_tasks.map((t) => (
                        <li
                          key={t.id}
                          className="flex items-center justify-between gap-3 py-3 text-xs"
                        >
                          <div className="min-w-0">
                            <Link
                              href={`/app/tasks/${t.id}`}
                              className="block truncate font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                            >
                              {t.title}
                            </Link>
                            <p className="mt-0.5 text-[11px] text-[var(--nbos-ink-muted)]">
                              {t.assignee_name || "Unassigned"} · {t.priority} priority
                            </p>
                          </div>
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
                        </li>
                      ))}
                    </ul>
                  )
                ) : effectiveQueueTab === "projects" && summary?.projects ? (
                  summary.projects.recent_projects.length === 0 ? (
                    <p className="py-4 text-xs text-[var(--nbos-ink-muted)]">
                      No visible projects assigned to your account.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--nbos-border-subtle)]">
                      {summary.projects.recent_projects.map((p) => (
                        <li
                          key={p.id}
                          className="flex items-center justify-between gap-4 py-3 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <Link
                              href={`/app/projects/${p.id}`}
                              className="block truncate font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                            >
                              {p.code} — {p.name}
                            </Link>
                            <div className="mt-1.5 h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-[var(--nbos-surface-2)]">
                              <div
                                className="h-full rounded-full bg-[var(--nbos-accent)]"
                                style={{ width: `${p.progress_percent}%` }}
                              />
                            </div>
                          </div>
                          <span className="nbos-mono font-semibold text-[var(--nbos-ink-primary)]">
                            {p.progress_percent}%
                          </span>
                        </li>
                      ))}
                    </ul>
                  )
                ) : hasPermission("audit.read") ? (
                  <DataTable
                    columns={auditColumns}
                    rows={auditEvents}
                    rowKey={(r) => r.id}
                    emptyTitle="No audit events yet"
                    emptyDescription="Actions in this organization are recorded automatically."
                  />
                ) : (
                  <p className="py-4 text-xs text-[var(--nbos-ink-muted)]">
                    No tasks or projects data accessible for your current role.
                  </p>
                )}
              </PagePanel>
            </div>

            {/* Right Dark Graphite Spotlight: AI & Platform Readiness */}
            <div className="min-w-0 lg:col-span-5">
              <section className="relative flex h-full flex-col justify-between overflow-hidden rounded-[var(--nbos-radius-lg)] bg-[var(--nbos-shell-bg)] p-6 text-[var(--nbos-shell-ink)] shadow-[var(--nbos-shadow-frame)]">
                {/* Subtle architectural corner lines */}
                <svg
                  className="pointer-events-none absolute -bottom-4 -right-4 opacity-15"
                  width="160"
                  height="160"
                  viewBox="0 0 160 160"
                  fill="none"
                  aria-hidden="true"
                >
                  <rect
                    x="24"
                    y="24"
                    width="112"
                    height="112"
                    rx="16"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                  <rect
                    x="48"
                    y="48"
                    width="112"
                    height="112"
                    rx="16"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>

                <div className="relative z-10 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.06em] text-[var(--nbos-accent-muted)]">
                      <Bot className="h-4 w-4" />
                      Platform & AI State
                    </span>
                    {aiStatus ? (
                      <Badge tone={aiStatus.configured ? "success" : "warning"}>
                        {aiStatus.configured
                          ? `${aiStatus.llm_provider} connected`
                          : "Unconfigured"}
                      </Badge>
                    ) : (
                      <Badge tone="neutral">Restricted</Badge>
                    )}
                  </div>

                  <div>
                    <h2 className="text-xl font-extrabold tracking-[-0.02em]">
                      {org?.name}
                    </h2>
                    <p className="nbos-mono mt-0.5 text-xs text-[var(--nbos-shell-muted)]">
                      /{org?.slug} · {currency} · {org?.timezone}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] p-3.5 text-xs">
                    <div>
                      <span className="text-[var(--nbos-shell-muted)]">
                        Active Modules
                      </span>
                      <p className="nbos-num mt-0.5 text-base font-bold">
                        {activeModulesCount} / {modules.length}
                      </p>
                    </div>
                    <div>
                      <span className="text-[var(--nbos-shell-muted)]">
                        Connectors
                      </span>
                      <p className="nbos-num mt-0.5 text-base font-bold">
                        {hasPermission("integrations.read")
                          ? `${connectedIntCount} / ${integrations.length} active`
                          : "Protected"}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-[var(--nbos-shell-muted)]">
                    {aiStatus
                      ? aiStatus.message
                      : "Enable AI Assistant or grant ai.use to query authorized workspace intelligence."}
                  </p>
                </div>

                <div className="relative z-10 mt-5 flex flex-wrap gap-2">
                  {isModuleEnabled("ai_assistant") && hasPermission("ai.use") && (
                    <Link
                      href="/app/ai"
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--nbos-tint-ice)] px-4 text-xs font-bold text-[#111318] transition-opacity hover:opacity-90"
                    >
                      Open AI Assistant
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                  {hasPermission("modules.configure") && (
                    <Link
                      href="/app/modules"
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] px-4 text-xs font-semibold text-[var(--nbos-shell-ink)] hover:border-[var(--nbos-shell-muted)]"
                    >
                      <Settings className="h-3.5 w-3.5" />
                      Modules
                    </Link>
                  )}
                </div>
              </section>
            </div>
          </div>

          {/* Row 3: Module Topology Strip + Notifications + Integrations (when permitted) */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-6">
              <PagePanel
                title="Module Topology"
                action={
                  hasPermission("modules.configure") ? (
                    <Link
                      href="/app/modules"
                      className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline"
                    >
                      Manage modules →
                    </Link>
                  ) : null
                }
              >
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {modules.map((mod) => (
                    <div
                      key={mod.code}
                      className="flex flex-col justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/55 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--nbos-ink-primary)]">
                          {mod.name}
                        </span>
                        <Badge tone={mod.enabled ? "success" : "neutral"}>
                          {mod.enabled ? "Enabled" : "Disabled"}
                        </Badge>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px]">
                        <span className="nbos-mono text-[var(--nbos-ink-muted)]">
                          {mod.code}
                        </span>
                        {mod.enabled && (
                          <Link
                            href={
                              MODULE_ROUTE_MAP[mod.code] ??
                              `/app/modules/${mod.code}`
                            }
                            className="font-semibold text-[var(--nbos-accent)] hover:underline"
                          >
                            Open →
                          </Link>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </PagePanel>
            </div>

            {hasPermission("notifications.read") && (
              <div className="min-w-0 lg:col-span-3">
                <PagePanel
                  title="Notifications"
                  action={
                    <Link
                      href="/app/notifications"
                      className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline"
                    >
                      Inbox
                    </Link>
                  }
                >
                  {notifications.length === 0 ? (
                    <p className="text-xs text-[var(--nbos-ink-muted)]">
                      No notifications yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--nbos-border-subtle)]">
                      {notifications.map((n) => (
                        <div key={n.id} className="py-2.5 first:pt-0 last:pb-0 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-semibold">
                              {n.title}
                            </span>
                            {!n.read_at && <Badge tone="accent">New</Badge>}
                          </div>
                          {n.body && (
                            <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--nbos-ink-muted)]">
                              {n.body}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </PagePanel>
              </div>
            )}

            {hasPermission("integrations.read") && (
              <div className="min-w-0 lg:col-span-3">
                <PagePanel
                  title="Connectors"
                  action={
                    <Link
                      href="/app/integrations"
                      className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline"
                    >
                      Inspect
                    </Link>
                  }
                >
                  <div className="divide-y divide-[var(--nbos-border-subtle)]">
                    {integrations.map((intg) => (
                      <div
                        key={intg.provider_code}
                        className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <Plug className="h-3.5 w-3.5 shrink-0 text-[var(--nbos-ink-muted)]" />
                          <span className="truncate font-medium">
                            {intg.display_name}
                          </span>
                        </div>
                        <Badge tone="neutral">{intg.status}</Badge>
                      </div>
                    ))}
                  </div>
                </PagePanel>
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
