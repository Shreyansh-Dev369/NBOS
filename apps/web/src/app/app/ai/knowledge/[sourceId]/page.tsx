"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, RefreshCw, Trash2 } from "lucide-react";
import { AISubNav } from "@/components/ai/ai-subnav";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MetricStrip } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type { AIKnowledgeSourceDetailRead } from "@/lib/types";

export default function KnowledgeDocumentDetailPage() {
  const params = useParams<{ sourceId: string }>();
  const router = useRouter();
  const sourceId = params.sourceId;
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;
  const canWrite = hasPermission("ai.knowledge.write");

  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const { data: doc, loading, error, reload } =
    useAsyncResource<AIKnowledgeSourceDetailRead | null>(
      () =>
        apiFetch<AIKnowledgeSourceDetailRead>(
          `/api/v1/organizations/${orgId}/ai/knowledge/${sourceId}`
        ),
      null,
      Boolean(orgId && sourceId),
      [orgId, sourceId]
    );

  const handleReprocess = async () => {
    if (!orgId) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/ai/knowledge/${sourceId}/reprocess`,
        { method: "POST" }
      );
      await reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Reprocess failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!orgId) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/ai/knowledge/${sourceId}`,
        { method: "DELETE" }
      );
      router.push("/app/ai/knowledge");
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Delete failed."
      );
      setBusy(false);
    }
  };

  return (
    <AppShell
      title={doc ? doc.title : "Knowledge Document"}
      subtitle={
        doc ? `${doc.filename || doc.source_type} · Version ${doc.version ?? 1}` : ""
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/app/ai/knowledge"
            className="inline-flex h-8 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-3 text-xs font-semibold hover:bg-[var(--nbos-surface-2)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All documents
          </Link>
          {canWrite && doc && (
            <>
              <Button
                size="sm"
                variant="secondary"
                loading={busy}
                onClick={() => void handleReprocess()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reprocess
              </Button>
              <Button
                size="sm"
                variant="danger"
                loading={busy}
                onClick={() => void handleDelete()}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </Button>
            </>
          )}
        </div>
      }
    >
      <AISubNav />

      {loading && !doc ? (
        <LoadingState label="Loading document processing details..." />
      ) : error ? (
        <ErrorState title="Document inaccessible" message={error} onRetry={reload} />
      ) : doc ? (
        <div className="space-y-6">
          {mutationError && (
            <ErrorState title="Action failed" message={mutationError} />
          )}

          {doc.error_message && (
            <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-warning)]/40 bg-[var(--nbos-warning-tint)] p-4 text-xs text-[var(--nbos-ink-primary)]">
              <strong>Processing Note / Diagnostic: </strong>
              {doc.error_message}
            </div>
          )}

          <MetricStrip
            items={[
              {
                label: "Status",
                value: doc.status,
                tone:
                  doc.status === "indexed"
                    ? "success"
                    : doc.status === "failed"
                      ? "danger"
                      : "warning",
              },
              { label: "Access Permission", value: doc.required_permission },
              {
                label: "Embedding Index",
                value: doc.embedding_dim
                  ? `${doc.embedding_provider} (${doc.embedding_dim}d)`
                  : "Not indexed",
              },
              {
                label: "SHA-256 Digest",
                value: doc.content_sha256 ? `${doc.content_sha256.slice(0, 14)}…` : "—",
              },
            ]}
          />

          <PagePanel title={`Indexed Chunks (${doc.chunks.length})`}>
            {doc.chunks.length === 0 ? (
              <p className="text-xs text-[var(--nbos-ink-muted)]">
                No chunks currently stored for this document.
              </p>
            ) : (
              <div className="space-y-3">
                {doc.chunks.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-3.5 text-xs"
                  >
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold">
                        Chunk #{c.chunk_index + 1}
                        {c.heading ? ` · ${c.heading}` : ""}
                        {c.page_number ? ` · Page ${c.page_number}` : ""}
                      </span>
                      <Badge tone={c.embedding_dim ? "success" : "neutral"}>
                        ~{c.token_estimate} tok ·{" "}
                        {c.embedding_dim ? `${c.embedding_dim}d vector` : "unembedded"}
                      </Badge>
                    </div>
                    <p className="whitespace-pre-wrap leading-relaxed text-[var(--nbos-ink-secondary)]">
                      {c.content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </PagePanel>
        </div>
      ) : null}
    </AppShell>
  );
}
