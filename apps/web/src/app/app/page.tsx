"use client";

import Link from "next/link";
import { useState } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { Input } from "@/components/ui/form-field";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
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
            `/api/v1/organizations/${orgId}/audit-events?limit=8`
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
        notifications: notifData.slice(0, 5),
        auditEvents: auditData.items,
        integrations: intData,
        aiStatus: aiData,
      };
    },
    INITIAL_OVERVIEW,
    Boolean(orgId),
    [orgId, dateFrom, dateTo]
  );

  const { org, modules, summary, notifications, auditEvents, aiStatus, integrations } =
    data;
  const currency = org?.currency ?? "USD";

  const auditColumns: TableColumn<AuditEventRead>[] = [
    {
      key: "action",
      header: "Event",
      render: (ev) => <span className="nbos-mono text-xs">{ev.action}</span>,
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

  return (
    <AppShell
      title="Workspace Overview"
      subtitle="Role-aware cross-module operations, database-backed metrics, and tenant governance status."
    >
      {loading && !org ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <div className="space-y-8">
          {org && (
            <section className="grid divide-y divide-[var(--nbos-border-subtle)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="p-4">
                <p className="text-[11px] uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                  Organization
                </p>
                <p className="mt-1 text-sm font-semibold">{org.name}</p>
                <p className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
                  /{org.slug}
                </p>
              </div>
              <div className="p-4">
                <p className="text-[11px] uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                  Locale & Currency
                </p>
                <p className="mt-1 text-sm font-semibold">
                  {org.currency} · {org.timezone}
                </p>
                <p className="text-xs text-[var(--nbos-ink-muted)]">
                  {org.industry}
                </p>
              </div>
              <div className="p-4">
                <p className="text-[11px] uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                  Active Modules
                </p>
                <p className="nbos-num mt-1 text-sm font-semibold">
                  {modules.filter((m) => m.enabled).length} / {modules.length}
                </p>
                {hasPermission("modules.configure") && (
                  <Link
                    href="/app/modules"
                    className="text-xs font-medium text-[var(--nbos-accent)] hover:underline"
                  >
                    Configure modules
                  </Link>
                )}
              </div>
              <div className="p-4">
                <p className="text-[11px] uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                  AI Provider State
                </p>
                <div className="mt-1">
                  {aiStatus ? (
                    <Badge tone={aiStatus.configured ? "success" : "warning"}>
                      {aiStatus.configured
                        ? `${aiStatus.llm_provider} connected`
                        : "Unconfigured"}
                    </Badge>
                  ) : (
                    <Badge tone="neutral">Module disabled / restricted</Badge>
                  )}
                </div>
                <p className="mt-1 text-xs text-[var(--nbos-ink-muted)]">
                  {aiStatus ? aiStatus.llm_model : "No live inference"}
                </p>
              </div>
            </section>
          )}

          {/* Cross-Module Database Analytics */}
          <section className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
                  Operational Intelligence
                </h2>
                <p className="text-xs text-[var(--nbos-ink-muted)]">
                  Live database aggregates strictly scoped to your tenant, enabled
                  modules, and RBAC permissions.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs text-[var(--nbos-ink-muted)]">
                  <span>From</span>
                  <Input
                    aria-label="Dashboard start date"
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="w-36"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-xs text-[var(--nbos-ink-muted)]">
                  <span>To</span>
                  <Input
                    aria-label="Dashboard end date"
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="w-36"
                  />
                </label>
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
            </div>

            {!hasAnyModuleMetrics ? (
              <div className="border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-6 text-xs text-[var(--nbos-ink-muted)]">
                No enabled operational modules are accessible for your role yet.
              </div>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {summary?.finance && (
                  <div className="border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-5 lg:col-span-2">
                    <div className="mb-4 flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-semibold text-[var(--nbos-ink-primary)]">
                          Finance Summary
                        </h3>
                        <p className="text-xs text-[var(--nbos-ink-muted)]">
                          Distinguishes invoiced totals, cash collected, and remaining
                          receivables.
                        </p>
                      </div>
                      <Link
                        href="/app/finance"
                        className="text-xs font-medium text-[var(--nbos-accent)] hover:underline"
                      >
                        Open Finance →
                      </Link>
                    </div>
                    <div className="grid gap-4 border-t border-[var(--nbos-border-subtle)] pt-4 sm:grid-cols-5">
                      <div>
                        <p className="text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                          Cash Received
                        </p>
                        <p className="nbos-mono mt-1 text-lg font-semibold text-[var(--nbos-success)]">
                          {currency} {summary.finance.cash_received}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                          Total Invoiced
                        </p>
                        <p className="nbos-mono mt-1 text-lg font-semibold">
                          {currency} {summary.finance.total_invoiced}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                          Outstanding Balance
                        </p>
                        <p className="nbos-mono mt-1 text-lg font-semibold text-[var(--nbos-warning)]">
                          {currency} {summary.finance.outstanding_balance}
                        </p>
                        <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                          {summary.finance.overdue_invoices_count} overdue
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                          Total Expenses
                        </p>
                        <p className="nbos-mono mt-1 text-lg font-semibold">
                          {currency} {summary.finance.total_expenses}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                          Net Operating
                        </p>
                        <p className="nbos-mono mt-1 text-lg font-semibold">
                          {currency} {summary.finance.net_operating_difference}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {summary?.crm && (
                  <div className="border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-[var(--nbos-ink-primary)]">
                        CRM Pipeline
                      </h3>
                      <Link
                        href="/app/crm"
                        className="text-xs font-medium text-[var(--nbos-accent)] hover:underline"
                      >
                        Open CRM →
                      </Link>
                    </div>
                    <div className="grid grid-cols-3 gap-3 border-b border-[var(--nbos-border-subtle)] pb-3 text-xs">
                      <div>
                        <p className="text-[var(--nbos-ink-muted)]">Open Pipeline</p>
                        <p className="nbos-mono mt-0.5 text-base font-semibold">
                          {currency} {summary.crm.open_pipeline_value}
                        </p>
                        <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                          {summary.crm.open_deals_count} active deals
                        </p>
                      </div>
                      <div>
                        <p className="text-[var(--nbos-ink-muted)]">Won Deals</p>
                        <p className="nbos-mono mt-0.5 text-base font-semibold text-[var(--nbos-success)]">
                          {currency} {summary.crm.won_deals_value}
                        </p>
                        <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                          {summary.crm.won_deals_count} won
                        </p>
                      </div>
                      <div>
                        <p className="text-[var(--nbos-ink-muted)]">Leads</p>
                        <p className="nbos-mono mt-0.5 text-base font-semibold">
                          {summary.crm.total_leads}
                        </p>
                        <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                          {summary.crm.converted_leads} converted
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 space-y-1.5">
                      {summary.crm.stages.map((st) => (
                        <div
                          key={st.stage_id}
                          className="flex items-center justify-between text-xs"
                        >
                          <span className="text-[var(--nbos-ink-secondary)]">
                            {st.stage_name} ({st.deal_count})
                          </span>
                          <span className="nbos-mono text-[var(--nbos-ink-muted)]">
                            {currency} {st.total_value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {summary?.erp && (
                  <div className="border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-[var(--nbos-ink-primary)]">
                        ERP Core Operations
                      </h3>
                      <Link
                        href="/app/erp"
                        className="text-xs font-medium text-[var(--nbos-accent)] hover:underline"
                      >
                        Open ERP →
                      </Link>
                    </div>
                    <div className="grid grid-cols-2 gap-4 text-xs">
                      <div>
                        <p className="text-[var(--nbos-ink-muted)]">Sales Recorded</p>
                        <p className="nbos-mono mt-0.5 text-base font-semibold">
                          {currency} {summary.erp.sales_total}
                        </p>
                        <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                          {summary.erp.sales_count} records
                        </p>
                      </div>
                      <div>
                        <p className="text-[var(--nbos-ink-muted)]">
                          Purchases Recorded
                        </p>
                        <p className="nbos-mono mt-0.5 text-base font-semibold">
                          {currency} {summary.erp.purchases_total}
                        </p>
                        <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                          {summary.erp.purchases_count} records
                        </p>
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-3 border-t border-[var(--nbos-border-subtle)] pt-3 text-xs">
                      <div>
                        <span className="text-[var(--nbos-ink-muted)]">Products: </span>
                        <span className="nbos-mono font-semibold">
                          {summary.erp.products_count}
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--nbos-ink-muted)]">Customers: </span>
                        <span className="nbos-mono font-semibold">
                          {summary.erp.customers_count}
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--nbos-ink-muted)]">Vendors: </span>
                        <span className="nbos-mono font-semibold">
                          {summary.erp.vendors_count}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {summary?.tasks && (
                  <div className="border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-[var(--nbos-ink-primary)]">
                        Shared Tasks
                      </h3>
                      <Link
                        href="/app/tasks"
                        className="text-xs font-medium text-[var(--nbos-accent)] hover:underline"
                      >
                        Open Tasks →
                      </Link>
                    </div>
                    <div className="grid grid-cols-4 gap-2 border-b border-[var(--nbos-border-subtle)] pb-3 text-xs">
                      <div>
                        <p className="text-[var(--nbos-ink-muted)]">My Open</p>
                        <p className="nbos-mono mt-0.5 text-base font-semibold">
                          {summary.tasks.my_open_count}
                        </p>
                      </div>
                      <div>
                        <p className="text-[var(--nbos-ink-muted)]">Overdue</p>
                        <p
                          className={`nbos-mono mt-0.5 text-base font-semibold ${
                            summary.tasks.counts.overdue > 0
                              ? "text-[var(--nbos-danger)]"
                              : ""
                          }`}
                        >
                          {summary.tasks.counts.overdue}
                        </p>
                      </div>
                      <div>
                        <p className="text-[var(--nbos-ink-muted)]">In Progress</p>
                        <p className="nbos-mono mt-0.5 text-base font-semibold">
                          {summary.tasks.counts.in_progress}
                        </p>
                      </div>
                      <div>
                        <p className="text-[var(--nbos-ink-muted)]">Completed</p>
                        <p className="nbos-mono mt-0.5 text-base font-semibold text-[var(--nbos-success)]">
                          {summary.tasks.counts.completed}
                        </p>
                      </div>
                    </div>
                    {summary.tasks.recent_tasks.length === 0 ? (
                      <p className="mt-3 text-xs text-[var(--nbos-ink-muted)]">
                        No workspace tasks recorded yet.
                      </p>
                    ) : (
                      <ul className="mt-2 divide-y divide-[var(--nbos-border-subtle)]">
                        {summary.tasks.recent_tasks.map((t) => (
                          <li
                            key={t.id}
                            className="flex items-center justify-between py-2 text-xs"
                          >
                            <Link
                              href={`/app/tasks/${t.id}`}
                              className="truncate font-medium hover:text-[var(--nbos-accent)] hover:underline"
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
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {summary?.projects && (
                  <div className="border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-[var(--nbos-ink-primary)]">
                        Projects Delivery
                      </h3>
                      <Link
                        href="/app/projects"
                        className="text-xs font-medium text-[var(--nbos-accent)] hover:underline"
                      >
                        Open Projects →
                      </Link>
                    </div>
                    <div className="grid grid-cols-3 gap-2 border-b border-[var(--nbos-border-subtle)] pb-3 text-xs">
                      <div>
                        <p className="text-[var(--nbos-ink-muted)]">Active / Total</p>
                        <p className="nbos-mono mt-0.5 text-base font-semibold">
                          {summary.projects.active_projects} /{" "}
                          {summary.projects.total_projects}
                        </p>
                      </div>
                      <div>
                        <p className="text-[var(--nbos-ink-muted)]">Avg Progress</p>
                        <p className="nbos-mono mt-0.5 text-base font-semibold text-[var(--nbos-accent)]">
                          {summary.projects.average_progress_percent}%
                        </p>
                      </div>
                      <div>
                        <p className="text-[var(--nbos-ink-muted)]">Overdue Tasks</p>
                        <p
                          className={`nbos-mono mt-0.5 text-base font-semibold ${
                            summary.projects.overdue_tasks_count > 0
                              ? "text-[var(--nbos-danger)]"
                              : ""
                          }`}
                        >
                          {summary.projects.overdue_tasks_count}
                        </p>
                      </div>
                    </div>
                    {summary.projects.recent_projects.length === 0 ? (
                      <p className="mt-3 text-xs text-[var(--nbos-ink-muted)]">
                        No visible projects assigned to you.
                      </p>
                    ) : (
                      <ul className="mt-2 divide-y divide-[var(--nbos-border-subtle)]">
                        {summary.projects.recent_projects.map((p) => (
                          <li
                            key={p.id}
                            className="flex items-center justify-between py-2 text-xs"
                          >
                            <Link
                              href={`/app/projects/${p.id}`}
                              className="truncate font-medium hover:text-[var(--nbos-accent)] hover:underline"
                            >
                              {p.code} — {p.name}
                            </Link>
                            <span className="nbos-mono text-[var(--nbos-ink-muted)]">
                              {p.progress_percent}%
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
                Module Topology
              </h2>
              {hasPermission("modules.configure") && (
                <Link
                  href="/app/modules"
                  className="text-xs font-medium text-[var(--nbos-accent)] hover:underline"
                >
                  Manage configuration
                </Link>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {modules.map((mod) => (
                <div
                  key={mod.code}
                  className="flex flex-col justify-between border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{mod.name}</span>
                      <Badge tone={mod.enabled ? "success" : "neutral"}>
                        {mod.enabled ? "Enabled" : "Disabled"}
                      </Badge>
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--nbos-ink-muted)]">
                      {mod.summary}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-[var(--nbos-border-subtle)] pt-3 text-xs">
                    <span className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                      {mod.code}
                    </span>
                    {mod.enabled && (
                      <Link
                        href={
                          MODULE_ROUTE_MAP[mod.code] ?? `/app/modules/${mod.code}`
                        }
                        className="font-medium text-[var(--nbos-accent)] hover:underline"
                      >
                        Open workspace
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-12">
            {hasPermission("notifications.read") && (
              <section className="space-y-3 lg:col-span-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
                    Recent Notifications
                  </h2>
                  <Link
                    href="/app/notifications"
                    className="text-xs font-medium text-[var(--nbos-accent)] hover:underline"
                  >
                    Inbox
                  </Link>
                </div>
                <div className="divide-y divide-[var(--nbos-border-subtle)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]">
                  {notifications.length === 0 ? (
                    <p className="px-4 py-4 text-xs text-[var(--nbos-ink-muted)]">
                      No notifications yet.
                    </p>
                  ) : (
                    notifications.map((n) => (
                      <div key={n.id} className="px-4 py-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{n.title}</span>
                          {!n.read_at && <Badge tone="accent">Unread</Badge>}
                        </div>
                        <p className="mt-0.5 text-[var(--nbos-ink-muted)]">
                          {n.body}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </section>
            )}

            {hasPermission("integrations.read") && (
              <section className="space-y-3 lg:col-span-3">
                <h2 className="text-sm font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
                  Integrations
                </h2>
                <div className="divide-y divide-[var(--nbos-border-subtle)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]">
                  {integrations.map((intg) => (
                    <div
                      key={intg.provider_code}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <div>
                        <p className="text-xs font-medium">{intg.display_name}</p>
                        <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                          {intg.provider_code}
                        </p>
                      </div>
                      <Badge tone="neutral">{intg.status}</Badge>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {hasPermission("audit.read") && (
              <section className="space-y-3 lg:col-span-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
                    Recent Audit Events
                  </h2>
                  <Link
                    href="/app/audit"
                    className="text-xs font-medium text-[var(--nbos-accent)] hover:underline"
                  >
                    Full trail
                  </Link>
                </div>
                <DataTable
                  columns={auditColumns}
                  rows={auditEvents}
                  rowKey={(r) => r.id}
                  emptyTitle="No audit events yet"
                  emptyDescription="Actions in this organization are recorded automatically."
                />
              </section>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
