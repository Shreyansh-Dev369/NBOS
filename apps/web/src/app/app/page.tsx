"use client";

import Link from "next/link";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  AIProviderStatusRead,
  AuditEventRead,
  IntegrationRead,
  ModuleRead,
  OrganizationRead,
  PaginatedResponse,
} from "@/lib/types";

interface OverviewData {
  org: OrganizationRead | null;
  modules: ModuleRead[];
  auditEvents: AuditEventRead[];
  aiStatus: AIProviderStatusRead | null;
  integrations: IntegrationRead[];
}

const INITIAL_OVERVIEW: OverviewData = {
  org: null,
  modules: [],
  auditEvents: [],
  aiStatus: null,
  integrations: [],
};

export default function WorkspaceOverviewPage() {
  const { activeMembership, hasPermission, isModuleEnabled } = useAuth();
  const orgId = activeMembership?.organization_id;

  const { data, loading, error, reload } = useAsyncResource<OverviewData>(
    async () => {
      if (!orgId) return INITIAL_OVERVIEW;
      const [orgData, modData] = await Promise.all([
        apiFetch<OrganizationRead>(`/api/v1/organizations/${orgId}`),
        apiFetch<ModuleRead[]>(`/api/v1/organizations/${orgId}/modules`),
      ]);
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
        auditEvents: auditData.items,
        integrations: intData,
        aiStatus: aiData,
      };
    },
    INITIAL_OVERVIEW,
    Boolean(orgId),
    [orgId]
  );

  const { org, modules, auditEvents, aiStatus, integrations } = data;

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

  return (
    <AppShell
      title="Workspace Overview"
      subtitle="Live configuration, module topology, and tenant governance status."
    >
      {loading ? (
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
                <Link
                  href="/app/modules"
                  className="text-xs font-medium text-[var(--nbos-accent)] hover:underline"
                >
                  Configure modules
                </Link>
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
                        href={`/app/modules/${mod.code}`}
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
            {hasPermission("integrations.read") && (
              <section className="space-y-3 lg:col-span-5">
                <h2 className="text-sm font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
                  Integration Connectors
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
              <section className="space-y-3 lg:col-span-7">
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
