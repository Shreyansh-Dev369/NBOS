"use client";

import { useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import type { AIModelConfigRead } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PagePanel } from "@/components/ui/page-panel";
import { useToast } from "@/components/ui/toast";

export function ModelRegistryPanel({
  orgId,
  models,
  canManage,
  onUpdated,
}: {
  orgId: string;
  models: AIModelConfigRead[];
  canManage: boolean;
  onUpdated: () => void;
}) {
  const toast = useToast();
  const [busyKey, setBusyKey] = useState<string | null>(null);

  async function toggleModel(
    model: AIModelConfigRead,
    patch: { is_enabled?: boolean; is_default?: boolean }
  ) {
    const key = `${model.provider}:${model.model_id}`;
    setBusyKey(key);
    try {
      const nextEnabled = patch.is_enabled ?? model.is_enabled;
      const nextDefault = nextEnabled ? (patch.is_default ?? model.is_default) : false;
      await apiFetch<AIModelConfigRead>(
        `/api/v1/organizations/${orgId}/ai/models`,
        {
          method: "PUT",
          body: JSON.stringify({
            provider: model.provider,
            model_id: model.model_id,
            capability: model.capability === "embedding" ? "embedding" : "chat",
            display_name: model.display_name,
            context_window: model.context_window,
            supports_streaming: model.supports_streaming,
            supports_tools: model.supports_tools,
            embedding_dim: model.embedding_dim,
            input_cost_per_1m: model.input_cost_per_1m,
            output_cost_per_1m: model.output_cost_per_1m,
            is_enabled: nextEnabled,
            is_default: nextDefault,
            notes: model.notes,
          }),
        }
      );
      toast.success(`Updated model settings for ${model.display_name}.`);
      onUpdated();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : "Failed to update model config."
      );
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <PagePanel
      title="AI Model & Embedding Registry"
      subtitle="Central provider-independent model catalog with tenant enablement, streaming capabilities, and verified cost availability."
    >
      {models.length === 0 ? (
        <p className="text-xs text-[var(--nbos-ink-muted)]">
          No model registry entries returned.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)]/70">
                <th className="px-3 py-2 font-semibold text-[var(--nbos-ink-muted)]">
                  Model
                </th>
                <th className="px-3 py-2 font-semibold text-[var(--nbos-ink-muted)]">
                  Capability
                </th>
                <th className="px-3 py-2 font-semibold text-[var(--nbos-ink-muted)]">
                  Specs
                </th>
                <th className="px-3 py-2 font-semibold text-[var(--nbos-ink-muted)]">
                  Pricing
                </th>
                <th className="px-3 py-2 font-semibold text-[var(--nbos-ink-muted)]">
                  Env Status
                </th>
                <th className="px-3 py-2 text-right font-semibold text-[var(--nbos-ink-muted)]">
                  Tenant Controls
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
              {models.map((m) => {
                const rowKey = `${m.provider}:${m.model_id}`;
                const isBusy = busyKey === rowKey;
                return (
                  <tr key={rowKey}>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-[var(--nbos-ink-primary)]">
                        {m.display_name}
                      </p>
                      <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                        {m.provider} · {m.model_id}
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        <Badge tone="info">{m.capability}</Badge>
                        {m.is_default && <Badge tone="accent">Default</Badge>}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-[var(--nbos-ink-secondary)]">
                      {m.capability === "embedding"
                        ? `${m.embedding_dim ?? "-"}d vector`
                        : `${m.context_window ? m.context_window.toLocaleString() : "-"} ctx · ${
                            m.supports_streaming ? "SSE" : "sync"
                          }`}
                    </td>
                    <td className="px-3 py-2.5 text-[var(--nbos-ink-secondary)]">
                      {m.cost_known && m.input_cost_per_1m
                        ? `$${m.input_cost_per_1m} / $${m.output_cost_per_1m ?? "0"} per 1M`
                        : "Unpriced"}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone={m.configured_in_env ? "success" : "neutral"}>
                        {m.configured_in_env ? "Configured" : "No env key"}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant={m.is_enabled ? "secondary" : "ghost"}
                          disabled={!canManage || isBusy}
                          onClick={() => toggleModel(m, { is_enabled: !m.is_enabled })}
                        >
                          {m.is_enabled ? "Enabled" : "Disabled"}
                        </Button>
                        {canManage && m.is_enabled && !m.is_default && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={isBusy}
                            onClick={() => toggleModel(m, { is_default: true })}
                          >
                            Set default
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </PagePanel>
  );
}
