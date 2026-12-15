"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { FolderPlus, RefreshCw, Search, Trash2, Upload } from "lucide-react";
import { AISubNav } from "@/components/ai/ai-subnav";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Select, Textarea } from "@/components/ui/form-field";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  AIKnowledgeCollectionRead,
  AIKnowledgeSourceRead,
  RAGRetrievedChunkRead,
} from "@/lib/types";

interface KnowledgeBundle {
  collections: AIKnowledgeCollectionRead[];
  sources: AIKnowledgeSourceRead[];
}

const INITIAL_KB: KnowledgeBundle = { collections: [], sources: [] };

const PERMISSION_OPTIONS = [
  "ai.use",
  "crm.read",
  "erp_core.read",
  "finance.read",
  "projects.read",
  "tasks.read",
  "audit.read",
];

function statusBadgeTone(
  status: string
): "success" | "warning" | "danger" | "neutral" {
  switch (status) {
    case "indexed":
      return "success";
    case "chunked_unembedded":
      return "warning";
    case "failed":
      return "danger";
    default:
      return "neutral";
  }
}

export default function AIKnowledgePage() {
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;
  const canWrite = hasPermission("ai.knowledge.write");

  const [collectionFilter, setCollectionFilter] = useState("");
  const [collectionModal, setCollectionModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AIKnowledgeSourceRead | null>(
    null
  );

  // Upload form
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadCollection, setUploadCollection] = useState("");
  const [uploadPermission, setUploadPermission] = useState("ai.use");
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  // Collection form
  const [collName, setCollName] = useState("");
  const [collDesc, setCollDesc] = useState("");
  const [collPerm, setCollPerm] = useState("ai.use");

  // Search preview
  const [searchQuery, setSearchQuery] = useState("");
  const [searchHits, setSearchHits] = useState<RAGRetrievedChunkRead[] | null>(
    null
  );

  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<KnowledgeBundle>(
    async () => {
      const qs = collectionFilter
        ? `?collection_id=${encodeURIComponent(collectionFilter)}`
        : "";
      const [collections, sources] = await Promise.all([
        apiFetch<AIKnowledgeCollectionRead[]>(
          `/api/v1/organizations/${orgId}/ai/collections`
        ),
        apiFetch<AIKnowledgeSourceRead[]>(
          `/api/v1/organizations/${orgId}/ai/knowledge${qs}`
        ),
      ]);
      return { collections, sources };
    },
    INITIAL_KB,
    Boolean(orgId),
    [orgId, collectionFilter]
  );

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || !uploadFile) return;
    setBusy(true);
    setMutationError(null);
    try {
      const formData = new FormData();
      formData.append("file", uploadFile);
      if (uploadTitle.trim()) formData.append("title", uploadTitle.trim());
      if (uploadCollection) formData.append("collection_id", uploadCollection);
      formData.append("required_permission", uploadPermission);

      await apiFetch(`/api/v1/organizations/${orgId}/ai/knowledge/upload`, {
        method: "POST",
        body: formData,
      });
      setUploadTitle("");
      setUploadFile(null);
      await reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Upload failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCollection = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/ai/collections`, {
        method: "POST",
        body: JSON.stringify({
          name: collName.trim(),
          description: collDesc.trim(),
          required_permission: collPerm,
        }),
      });
      setCollName("");
      setCollDesc("");
      setCollPerm("ai.use");
      setCollectionModal(false);
      await reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to create collection."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReprocess = async (sourceId: string) => {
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
        err instanceof ApiClientError ? err.message : "Reprocessing failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!orgId || !deleteTarget) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/ai/knowledge/${deleteTarget.id}`,
        { method: "DELETE" }
      );
      setDeleteTarget(null);
      await reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Delete failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || !searchQuery.trim()) return;
    setBusy(true);
    setMutationError(null);
    try {
      const hits = await apiFetch<RAGRetrievedChunkRead[]>(
        `/api/v1/organizations/${orgId}/ai/rag/search`,
        {
          method: "POST",
          body: JSON.stringify({
            query: searchQuery.trim(),
            collection_id: collectionFilter || null,
            top_k: 5,
          }),
        }
      );
      setSearchHits(hits);
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Retrieval query failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const columns: TableColumn<AIKnowledgeSourceRead>[] = [
    {
      key: "title",
      header: "Document",
      render: (s) => (
        <div>
          <Link
            href={`/app/ai/knowledge/${s.id}`}
            className="font-medium text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
          >
            {s.title}
          </Link>
          <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {s.filename || s.source_type} · v{s.version ?? 1}
            {s.collection_name ? ` · ${s.collection_name}` : ""}
          </p>
        </div>
      ),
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
      header: "Status",
      render: (s) => (
        <div className="space-y-1">
          <Badge tone={statusBadgeTone(s.status)}>{s.status}</Badge>
          {s.error_message && (
            <p className="max-w-xs truncate text-[11px] text-[var(--nbos-danger)]">
              {s.error_message}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "chunks",
      header: "Chunks / Dim",
      align: "right",
      render: (s) => (
        <span className="nbos-mono text-xs">
          {s.chunk_count}
          {s.embedding_dim ? ` · ${s.embedding_dim}d` : ""}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (s) =>
        canWrite ? (
          <div className="flex justify-end gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              aria-label={`Reprocess ${s.title}`}
              onClick={() => void handleReprocess(s.id)}
            >
              <RefreshCw className="h-3 w-3" />
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              aria-label={`Delete ${s.title}`}
              onClick={() => setDeleteTarget(s)}
            >
              <Trash2 className="h-3 w-3 text-[var(--nbos-danger)]" />
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <AppShell
      title="AI Knowledge Base & RAG"
      subtitle="Upload business documents (PDF, DOCX, Markdown, TXT), inspect chunking & pgvector status, and scope access by RBAC permissions."
      actions={
        canWrite ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setCollectionModal(true)}
          >
            <FolderPlus className="h-3.5 w-3.5" />
            New collection
          </Button>
        ) : null
      }
    >
      <AISubNav />

      {(error || mutationError) && (
        <div className="mb-4">
          <ErrorState
            title="Knowledge Base notice"
            message={mutationError ?? error ?? "Unexpected error"}
            onRetry={reload}
          />
        </div>
      )}

      <div className="space-y-6">
        {canWrite && (
          <section className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-5">
            <h2 className="mb-3 text-sm font-semibold">
              Upload & Ingest Business Document
            </h2>
            <form
              onSubmit={handleUpload}
              className="grid gap-3 md:grid-cols-12 md:items-end"
            >
              <div className="md:col-span-4">
                <FormField
                  label="File (.pdf, .docx, .md, .txt · max 10MB)"
                  htmlFor="kb-file"
                  required
                >
                  <Input
                    id="kb-file"
                    type="file"
                    accept=".pdf,.docx,.md,.markdown,.txt"
                    required
                    onChange={(e) =>
                      setUploadFile(e.target.files?.[0] ?? null)
                    }
                  />
                </FormField>
              </div>
              <div className="md:col-span-3">
                <FormField label="Document Title (optional)" htmlFor="kb-up-title">
                  <Input
                    id="kb-up-title"
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    placeholder="Employee Handbook 2026"
                  />
                </FormField>
              </div>
              <div className="md:col-span-2">
                <FormField label="Collection" htmlFor="kb-up-coll">
                  <Select
                    id="kb-up-coll"
                    value={uploadCollection}
                    onChange={(e) => setUploadCollection(e.target.value)}
                  >
                    <option value="">Default (none)</option>
                    {data.collections.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>
              <div className="md:col-span-2">
                <FormField label="Access Permission" htmlFor="kb-up-perm">
                  <Select
                    id="kb-up-perm"
                    value={uploadPermission}
                    onChange={(e) => setUploadPermission(e.target.value)}
                  >
                    {PERMISSION_OPTIONS.filter((p) => hasPermission(p)).map(
                      (p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      )
                    )}
                  </Select>
                </FormField>
              </div>
              <div className="md:col-span-1">
                <Button
                  type="submit"
                  className="w-full"
                  loading={busy}
                  disabled={!uploadFile}
                >
                  <Upload className="h-3.5 w-3.5" />
                  Ingest
                </Button>
              </div>
            </form>
          </section>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
                Authorized Documents ({data.sources.length})
              </h2>
              <div className="w-56">
                <Select
                  aria-label="Filter by collection"
                  value={collectionFilter}
                  onChange={(e) => setCollectionFilter(e.target.value)}
                >
                  <option value="">All collections</option>
                  {data.collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {loading && data.sources.length === 0 ? (
              <LoadingState label="Loading authorized knowledge documents..." />
            ) : (
              <DataTable
                columns={columns}
                rows={data.sources}
                rowKey={(s) => s.id}
                emptyTitle="No accessible documents uploaded"
                emptyDescription="Upload PDF, DOCX, Markdown, or TXT documents to power permission-aware RAG search."
              />
            )}
          </div>

          <aside className="space-y-4 lg:col-span-4">
            <section className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-4">
              <h2 className="mb-3 text-sm font-semibold">
                Semantic Retrieval Check
              </h2>
              <form onSubmit={handleSearch} className="space-y-3">
                <FormField label="Search Query" htmlFor="rag-q">
                  <Input
                    id="rag-q"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="What is the SLA response time?"
                  />
                </FormField>
                <Button
                  size="sm"
                  type="submit"
                  variant="secondary"
                  loading={busy}
                  disabled={!searchQuery.trim()}
                >
                  <Search className="h-3.5 w-3.5" />
                  Test pgvector retrieval
                </Button>
              </form>

              {searchHits !== null && (
                <div className="mt-4 space-y-2 border-t border-[var(--nbos-border-subtle)] pt-3">
                  {searchHits.length === 0 ? (
                    <p className="text-xs text-[var(--nbos-ink-muted)]">
                      No indexed chunks matched your query and permissions (or
                      embedding provider is unconfigured).
                    </p>
                  ) : (
                    searchHits.map((hit) => (
                      <div
                        key={hit.chunk_id}
                        className="rounded border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            href={`/app/ai/knowledge/${hit.source_id}`}
                            className="font-medium text-[var(--nbos-accent)] hover:underline"
                          >
                            {hit.document_title}
                          </Link>
                          <span className="nbos-mono text-[11px]">
                            sim {hit.similarity.toFixed(3)}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-3 text-[11px] text-[var(--nbos-ink-secondary)]">
                          {hit.content}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>
          </aside>
        </div>
      </div>

      <Dialog
        open={collectionModal}
        title="Create knowledge collection"
        description="Collections group documents under a minimum RBAC permission gate."
        onClose={() => setCollectionModal(false)}
      >
        <form onSubmit={handleCreateCollection} className="space-y-4">
          <FormField label="Collection Name" required>
            <Input
              required
              minLength={2}
              value={collName}
              onChange={(e) => setCollName(e.target.value)}
              placeholder="Finance & Compliance Policies"
            />
          </FormField>
          <FormField label="Description">
            <Textarea
              value={collDesc}
              onChange={(e) => setCollDesc(e.target.value)}
            />
          </FormField>
          <FormField label="Required Permission">
            <Select
              value={collPerm}
              onChange={(e) => setCollPerm(e.target.value)}
            >
              {PERMISSION_OPTIONS.filter((p) => hasPermission(p)).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
          </FormField>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCollectionModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Create collection
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        title="Delete document and chunks?"
        description="Deletes the document and immediately purges all vector chunks so deleted content can never be retrieved."
        onClose={() => setDeleteTarget(null)}
      >
        <div className="space-y-4 text-xs">
          <p>
            Document: <strong>{deleteTarget?.title}</strong>
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={() => void handleDelete()}
            >
              Confirm delete
            </Button>
          </div>
        </div>
      </Dialog>
    </AppShell>
  );
}
