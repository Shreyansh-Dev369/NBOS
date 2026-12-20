"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ModuleAccessGuard } from "@/components/modules/module-shared";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { FormField, Input } from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { MCPConsole } from "@/components/ai/mcp-console";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  AIKnowledgeSourceRead,
  AIProviderStatusRead,
  IntegrationRead,
} from "@/lib/types";

interface IntegrationsBundle {
  integrations: IntegrationRead[];
  aiStatus: AIProviderStatusRead | null;
  sources: AIKnowledgeSourceRead[];
}

const INITIAL_BUNDLE: IntegrationsBundle = {
  integrations: [],
  aiStatus: null,
  sources: [],
};

export default function IntegrationsAndAIPage() {
  return (
    <ModuleAccessGuard
      moduleName="Integrations & AI Gateway"
      permission="integrations.read"
      loadingLabel="Loading integrations and MCP gateway..."
    >
      <IntegrationsAndAIInner />
    </ModuleAccessGuard>
  );
}

function IntegrationsAndAIInner() {
  const { activeMembership, hasPermission, isModuleEnabled } = useAuth();
  const orgId = activeMembership?.organization_id;

  const { data, loading, error, reload, setData } =
    useAsyncResource<IntegrationsBundle>(
      async () => {
        const intData = await apiFetch<IntegrationRead[]>(
          `/api/v1/organizations/${orgId}/integrations`
        );
        if (isModuleEnabled("ai_assistant") && hasPermission("ai.use")) {
          const [st, kb] = await Promise.all([
            apiFetch<AIProviderStatusRead>(
              `/api/v1/organizations/${orgId}/ai/status`
            ),
            apiFetch<AIKnowledgeSourceRead[]>(
              `/api/v1/organizations/${orgId}/ai/knowledge`
            ),
          ]);
          return { integrations: intData, aiStatus: st, sources: kb };
        }
        return { integrations: intData, aiStatus: null, sources: [] };
      },
      INITIAL_BUNDLE,
      Boolean(orgId),
      [orgId]
    );

  const [sourceTitle, setSourceTitle] = useState("");
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onRegisterSource = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setSubmitting(true);
    setMutationError(null);
    try {
      const created = await apiFetch<AIKnowledgeSourceRead>(
        `/api/v1/organizations/${orgId}/ai/knowledge`,
        {
          method: "POST",
          body: JSON.stringify({
            title: sourceTitle,
            source_type: "document",
            required_permission: "ai.use",
          }),
        }
      );
      setData((prev) => ({ ...prev, sources: [created, ...prev.sources] }));
      setSourceTitle("");
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Failed to register knowledge source."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const sourceColumns: TableColumn<AIKnowledgeSourceRead>[] = [
    {
      key: "title",
      header: "Knowledge Source",
      render: (s) => <span className="font-semibold">{s.title}</span>,
    },
    {
      key: "perm",
      header: "Required Permission",
      render: (s) => (
        <span className="nbos-mono text-xs">{s.required_permission}</span>
      ),
    },
    {
      key: "status",
      header: "Ingestion Status",
      render: (s) => <Badge tone="neutral">{s.status}</Badge>,
    },
    {
      key: "chunks",
      header: "Chunks",
      align: "right",
      render: (s) => <span className="nbos-num text-xs">{s.chunk_count}</span>,
    },
  ];

  const displayError = mutationError ?? error;

  return (
    <AppShell
      title="Integrations & AI Readiness"
      subtitle="Transparent configuration state for external connectors, MCP gateways, and LLM adapters."
    >
      {loading ? (
        <LoadingState />
      ) : (
        <div className="space-y-8">
          {displayError && <ErrorState message={displayError} onRetry={reload} />}

          <PagePanel
            title="External & MCP Connectors"
            subtitle="Connectors stay cleanly disconnected until credentials and sync handlers are active."
            padded={false}
          >
            <div className="divide-y divide-[var(--nbos-border-subtle)]">
              {data.integrations.map((intg) => (
                <div
                  key={intg.provider_code}
                  className="flex flex-col justify-between gap-2 p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="text-sm font-semibold">{intg.display_name}</p>
                    <p className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
                      {intg.provider_code} · Credentials must be configured in
                      backend secrets before enabling live sync.
                    </p>
                  </div>
                  <Badge tone="neutral">{intg.status}</Badge>
                </div>
              ))}
            </div>
          </PagePanel>

          {orgId && (
            <MCPConsole
              orgId={orgId}
              canManage={hasPermission("integrations.manage")}
            />
          )}

          {data.aiStatus && (
            <section className="space-y-4">
              <PagePanel
                title="AI Provider Adapter Status"
                subtitle={data.aiStatus.message}
                action={
                  <Badge tone={data.aiStatus.configured ? "success" : "warning"}>
                    {data.aiStatus.configured ? "Configured" : "Unconfigured"}
                  </Badge>
                }
              >
                <div className="flex flex-wrap gap-4 text-xs">
                  <Link
                    href="/app/ai"
                    className="font-semibold text-[var(--nbos-accent)] hover:underline"
                  >
                    Open AI Assistant →
                  </Link>
                  <Link
                    href="/app/ai/knowledge"
                    className="font-semibold text-[var(--nbos-accent)] hover:underline"
                  >
                    Knowledge Base Documents →
                  </Link>
                  {hasPermission("ai.usage.read") && (
                    <Link
                      href="/app/ai/usage"
                      className="font-semibold text-[var(--nbos-accent)] hover:underline"
                    >
                      Usage & Quotas →
                    </Link>
                  )}
                </div>
                <div className="mt-4 grid gap-3 border-t border-[var(--nbos-border-subtle)] pt-3 text-xs sm:grid-cols-2">
                  <div>
                    <span className="text-[var(--nbos-ink-muted)]">
                      LLM Provider:{" "}
                    </span>
                    <span className="nbos-mono font-medium">
                      {data.aiStatus.llm_provider} ({data.aiStatus.llm_model})
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--nbos-ink-muted)]">
                      Embedding Provider:{" "}
                    </span>
                    <span className="nbos-mono font-medium">
                      {data.aiStatus.embedding_provider} (
                      {data.aiStatus.embedding_model})
                    </span>
                  </div>
                </div>
              </PagePanel>

              {hasPermission("ai.knowledge.write") && (
                <PagePanel title="Register Tenant Knowledge Source">
                  <form
                    onSubmit={(e) => void onRegisterSource(e)}
                    className="flex flex-col gap-3 sm:flex-row sm:items-end"
                  >
                    <div className="flex-1">
                      <FormField
                        label="Knowledge Source Title"
                        htmlFor="kb-title"
                        required
                      >
                        <Input
                          id="kb-title"
                          required
                          value={sourceTitle}
                          onChange={(e) => setSourceTitle(e.target.value)}
                          placeholder="Standard Operating Procedures v1"
                        />
                      </FormField>
                    </div>
                    <Button type="submit" loading={submitting}>
                      Register source
                    </Button>
                  </form>
                </PagePanel>
              )}

              <DataTable
                columns={sourceColumns}
                rows={data.sources}
                rowKey={(s) => s.id}
                emptyTitle="No AI knowledge sources registered"
                emptyDescription="Knowledge sources are isolated by organization and permission-filtered during retrieval."
              />
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}
