"use client";

import Link from "next/link";
import { ArrowUpRight, Bot, Plug, Settings } from "lucide-react";
import { ModuleStatusIndicator } from "@/components/product";
import { Badge } from "@/components/ui/badge";
import { PagePanel } from "@/components/ui/page-panel";
import { formatWorkspaceDate, useUserPreferences } from "@/lib/preferences-context";
import type {
  AIProviderStatusRead,
  DashboardActivityItem,
  IntegrationRead,
  ModuleRead,
  OrganizationRead,
} from "@/lib/types";

const MODULE_ROUTE_MAP: Record<string, string> = {
  tasks: "/app/tasks",
  erp_core: "/app/erp",
  crm: "/app/crm",
  finance: "/app/finance",
  projects: "/app/projects",
  ai_assistant: "/app/ai",
};

export function BusinessActivityFeedPanel({
  activities,
  canReadAudit,
}: {
  activities: readonly DashboardActivityItem[];
  canReadAudit: boolean;
}) {
  const { prefs } = useUserPreferences();

  return (
    <PagePanel
      title="Business Activity"
      subtitle="Permission-scoped operational and audit events across active modules."
      action={
        canReadAudit ? (
          <Link
            href="/app/audit"
            className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline"
          >
            Audit log →
          </Link>
        ) : null
      }
    >
      {activities.length === 0 ? (
        <p className="py-6 text-center text-xs text-[var(--nbos-ink-muted)]">
          No recent activity recorded in your permitted modules yet.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--nbos-border-subtle)]">
          {activities.map((ev) => (
            <li key={ev.id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-[var(--nbos-ink-primary)]">
                    {ev.actor_name}
                  </span>
                  <span className="text-[var(--nbos-ink-secondary)]">{ev.event}</span>
                  {ev.href ? (
                    <Link
                      href={ev.href}
                      className="font-semibold text-[var(--nbos-accent)] hover:underline"
                    >
                      {ev.entity_label}
                    </Link>
                  ) : (
                    <span className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                      {ev.entity_label}
                    </span>
                  )}
                </div>
                <p className="nbos-mono mt-0.5 text-[11px] text-[var(--nbos-ink-muted)]">
                  {ev.module_code} · {formatWorkspaceDate(ev.created_at, prefs.dateFormat)}
                </p>
              </div>
              <Badge tone={ev.outcome === "success" ? "success" : "danger"}>
                {ev.outcome}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </PagePanel>
  );
}

export function PlatformReadinessSpotlight({
  org,
  modules,
  aiStatus,
  integrations,
  canReadIntegrations,
  canConfigureModules,
  canUseAi,
}: {
  org: OrganizationRead | null;
  modules: readonly ModuleRead[];
  aiStatus: AIProviderStatusRead | null;
  integrations: readonly IntegrationRead[];
  canReadIntegrations: boolean;
  canConfigureModules: boolean;
  canUseAi: boolean;
}) {
  const activeCount = modules.filter((m) => m.enabled).length;
  const connectedCount = integrations.filter((i) => i.status !== "disconnected").length;

  return (
    <section className="relative flex h-full flex-col justify-between overflow-hidden rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-bg)] p-6 text-[var(--nbos-shell-ink)] shadow-[var(--nbos-shadow-frame)]">
      <div className="relative z-10 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.06em] text-[var(--nbos-accent-muted)]">
            <Bot className="h-4 w-4" aria-hidden="true" />
            Platform & AI State
          </span>
          {aiStatus ? (
            <Badge tone={aiStatus.configured ? "success" : "warning"}>
              {aiStatus.configured ? `${aiStatus.llm_provider} connected` : "Unconfigured"}
            </Badge>
          ) : (
            <Badge tone="neutral">Restricted</Badge>
          )}
        </div>

        <div>
          <h2 className="text-xl font-extrabold tracking-[-0.02em]">{org?.name}</h2>
          <p className="nbos-mono mt-0.5 text-xs text-[var(--nbos-shell-muted)]">
            /{org?.slug} · {org?.currency ?? "USD"} · {org?.timezone ?? "UTC"}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] p-3.5 text-xs">
          <div>
            <span className="text-[var(--nbos-shell-muted)]">Active Modules</span>
            <p className="nbos-num mt-0.5 text-base font-bold">
              {activeCount} / {modules.length}
            </p>
          </div>
          <div>
            <span className="text-[var(--nbos-shell-muted)]">Connectors</span>
            <p className="nbos-num mt-0.5 text-base font-bold">
              {canReadIntegrations
                ? `${connectedCount} / ${integrations.length} active`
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
        {canUseAi && (
          <Link
            href="/app/ai"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--nbos-shell-badge-bg)] px-4 text-xs font-bold text-[var(--nbos-shell-badge-ink)] transition-opacity hover:opacity-90"
          >
            Open AI Assistant
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
        {canConfigureModules && (
          <Link
            href="/app/modules"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] px-4 text-xs font-semibold text-[var(--nbos-shell-ink)] hover:border-[var(--nbos-shell-muted)]"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            Modules
          </Link>
        )}
      </div>
    </section>
  );
}

export function ModuleTopologyPanel({
  modules,
  integrations,
  canConfigureModules,
  canReadIntegrations,
  hasPermission,
}: {
  modules: readonly ModuleRead[];
  integrations: readonly IntegrationRead[];
  canConfigureModules: boolean;
  canReadIntegrations: boolean;
  hasPermission: (code: string) => boolean;
}) {
  const permByModule: Record<string, string> = {
    tasks: "tasks.read",
    erp_core: "erp_core.read",
    crm: "crm.read",
    finance: "finance.read",
    projects: "projects.read",
    ai_assistant: "ai.use",
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className={canReadIntegrations ? "min-w-0 lg:col-span-8" : "min-w-0 lg:col-span-12"}>
        <PagePanel
          title="Module Availability"
          subtitle="Modules reflect server-persisted organization enablement and your granted permissions."
          action={
            canConfigureModules ? (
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
            {modules.map((mod) => {
              const reqPerm = permByModule[mod.code];
              const permitted = !reqPerm || hasPermission(reqPerm);
              const state = !mod.enabled
                ? "disabled"
                : !permitted
                  ? "restricted"
                  : "enabled";
              const route = MODULE_ROUTE_MAP[mod.code];
              return (
                <div key={mod.code} className="space-y-1">
                  <ModuleStatusIndicator
                    name={mod.name}
                    code={mod.code}
                    state={state}
                    dependencyNote={
                      !mod.enabled
                        ? "Module disabled for this organization"
                        : !permitted
                          ? `Requires ${reqPerm}`
                          : mod.depends_on.length > 0
                            ? `Uses ${mod.depends_on.join(", ")}`
                            : undefined
                    }
                  />
                  {state === "enabled" && route && (
                    <div className="flex justify-end px-1">
                      <Link
                        href={route}
                        className="text-[11px] font-semibold text-[var(--nbos-accent)] hover:underline"
                      >
                        Open {mod.name} →
                      </Link>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </PagePanel>
      </div>

      {canReadIntegrations && (
        <div className="min-w-0 lg:col-span-4">
          <PagePanel
            title="Connectors"
            action={
              <Link
                href="/app/integrations"
                className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline"
              >
                Inspect →
              </Link>
            }
          >
            {integrations.length === 0 ? (
              <p className="text-xs text-[var(--nbos-ink-muted)]">
                No connectors registered.
              </p>
            ) : (
              <div className="divide-y divide-[var(--nbos-border-subtle)]">
                {integrations.map((intg) => (
                  <div
                    key={intg.provider_code}
                    className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Plug
                        className="h-3.5 w-3.5 shrink-0 text-[var(--nbos-ink-muted)]"
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium">
                        {intg.display_name}
                      </span>
                    </div>
                    <Badge tone="neutral">{intg.status}</Badge>
                  </div>
                ))}
              </div>
            )}
          </PagePanel>
        </div>
      )}
    </div>
  );
}
