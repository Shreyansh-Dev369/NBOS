"use client";

import { useState } from "react";
import { ModuleAccessGuard } from "@/components/modules/module-shared";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { MetricStrip } from "@/components/ui/metric-card";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type { ModuleRead } from "@/lib/types";

export default function ModulesPage() {
  return (
    <ModuleAccessGuard
      moduleName="Modules & Capabilities"
      permission="modules.read"
      loadingLabel="Loading workspace modules..."
    >
      <ModulesPageInner />
    </ModuleAccessGuard>
  );
}

function ModulesPageInner() {
  const { activeMembership, hasPermission, refreshMe } = useAuth();
  const orgId = activeMembership?.organization_id;

  const {
    data: modules,
    loading,
    error,
    setData: setModules,
  } = useAsyncResource<ModuleRead[]>(
    () => apiFetch<ModuleRead[]>(`/api/v1/organizations/${orgId}/modules`),
    [],
    Boolean(orgId),
    [orgId]
  );

  const [mutationError, setMutationError] = useState<string | null>(null);
  const [pendingToggle, setPendingToggle] = useState<ModuleRead | null>(null);
  const [busyCode, setBusyCode] = useState<string | null>(null);

  const applyModuleToggle = async (mod: ModuleRead, nextEnabled: boolean) => {
    if (!orgId) return;
    setBusyCode(mod.code);
    setMutationError(null);
    try {
      const updated = await apiFetch<ModuleRead>(
        `/api/v1/organizations/${orgId}/modules/${mod.code}`,
        {
          method: "PUT",
          body: JSON.stringify({ enabled: nextEnabled }),
        }
      );
      setModules((prev) =>
        prev.map((m) => (m.code === mod.code ? updated : m))
      );
      await refreshMe();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to update module status."
      );
    } finally {
      setBusyCode(null);
      setPendingToggle(null);
    }
  };

  const canConfigure = hasPermission("modules.configure");
  const displayError = mutationError ?? error;
  const enabledCount = modules.filter((m) => m.enabled).length;

  return (
    <AppShell
      title="Module Configuration"
      subtitle="Persistent per-organization module registry with prerequisite verification and data preservation."
    >
      <div className="space-y-6">
        {displayError && (
          <ErrorState title="Module configuration error" message={displayError} />
        )}

        <MetricStrip
          columnsClass="sm:grid-cols-3"
          items={[
            { label: "Available Modules", value: modules.length },
            { label: "Active in Workspace", value: enabledCount, tone: "success" },
            {
              label: "Access Control",
              value: canConfigure ? "Configurable" : "Read only",
            },
          ]}
        />

        {loading ? (
          <LoadingState />
        ) : (
          <div className="divide-y divide-[var(--nbos-border-subtle)] overflow-hidden rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] shadow-[var(--nbos-shadow-card)]">
            {modules.map((mod) => (
              <div
                key={mod.code}
                className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-bold">{mod.name}</h2>
                    <span className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
                      {mod.code}
                    </span>
                    <Badge tone={mod.enabled ? "success" : "neutral"}>
                      {mod.enabled ? "Enabled" : "Disabled"}
                    </Badge>
                  </div>
                  <p className="max-w-2xl text-xs text-[var(--nbos-ink-secondary)]">
                    {mod.summary}
                  </p>
                  {mod.depends_on.length > 0 && (
                    <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                      Prerequisite module(s):{" "}
                      <span className="nbos-mono">{mod.depends_on.join(", ")}</span>
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {canConfigure ? (
                    <Button
                      variant={mod.enabled ? "secondary" : "primary"}
                      size="sm"
                      loading={busyCode === mod.code}
                      onClick={() => {
                        if (mod.enabled) {
                          setPendingToggle(mod);
                        } else {
                          void applyModuleToggle(mod, true);
                        }
                      }}
                    >
                      {mod.enabled ? "Disable module" : "Enable module"}
                    </Button>
                  ) : (
                    <Badge tone="neutral">Read only</Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog
        open={Boolean(pendingToggle)}
        title={`Disable ${pendingToggle?.name ?? ""}?`}
        description="Disabling removes the module from workspace navigation and blocks its API routes. Existing records remain preserved in your organization database."
        onClose={() => setPendingToggle(null)}
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setPendingToggle(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={Boolean(busyCode)}
            onClick={() => {
              if (pendingToggle) void applyModuleToggle(pendingToggle, false);
            }}
          >
            Confirm disable
          </Button>
        </div>
      </Dialog>
    </AppShell>
  );
}
