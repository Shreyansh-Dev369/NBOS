"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  CheckCircle2,
  FileText,
  MessageSquarePlus,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import { AISubNav } from "@/components/ai/ai-subnav";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormField, Select, Textarea } from "@/components/ui/form-field";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch, apiStreamFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  AIAssistantChatResponse,
  AICitationRead,
  AIConversationDetailRead,
  AIConversationRead,
  AIKnowledgeCollectionRead,
  AIProviderStatusRead,
} from "@/lib/types";

interface AssistantBundle {
  status: AIProviderStatusRead | null;
  conversations: AIConversationRead[];
  collections: AIKnowledgeCollectionRead[];
  activeDetail: AIConversationDetailRead | null;
}

const INITIAL_BUNDLE: AssistantBundle = {
  status: null,
  conversations: [],
  collections: [],
  activeDetail: null,
};

function citationHref(c: AICitationRead): string | null {
  if (c.source_type === "document") return `/app/ai/knowledge/${c.source_id}`;
  if (c.module_or_collection === "crm") {
    return c.title.startsWith("CRM Lead:")
      ? `/app/crm/leads/${c.source_id}`
      : `/app/crm/deals/${c.source_id}`;
  }
  if (c.module_or_collection === "finance") {
    return `/app/finance/invoices/${c.source_id}`;
  }
  if (c.module_or_collection === "tasks") return `/app/tasks/${c.source_id}`;
  if (c.module_or_collection === "projects") return `/app/projects/${c.source_id}`;
  return null;
}

export default function AIAssistantPage() {
  const { activeMembership, hasPermission, isModuleEnabled } = useAuth();
  const orgId = activeMembership?.organization_id;
  const canApprove = hasPermission("ai.approve");

  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [collectionId, setCollectionId] = useState("");
  const [includeKnowledge, setIncludeKnowledge] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [streamingText, setStreamingText] = useState("");
  const [sending, setSending] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<AssistantBundle>(
    async () => {
      const [status, conversations, collections] = await Promise.all([
        apiFetch<AIProviderStatusRead>(`/api/v1/organizations/${orgId}/ai/status`),
        apiFetch<AIConversationRead[]>(
          `/api/v1/organizations/${orgId}/ai/conversations`
        ),
        apiFetch<AIKnowledgeCollectionRead[]>(
          `/api/v1/organizations/${orgId}/ai/collections`
        ),
      ]);
      const targetId = selectedConvId;
      const activeDetail = targetId
        ? await apiFetch<AIConversationDetailRead>(
            `/api/v1/organizations/${orgId}/ai/conversations/${targetId}`
          ).catch(() => null)
        : null;
      return { status, conversations, collections, activeDetail };
    },
    INITIAL_BUNDLE,
    Boolean(orgId),
    [orgId, selectedConvId]
  );

  const suggestedPrompts: string[] = [];
  if (isModuleEnabled("crm") && hasPermission("crm.read")) {
    suggestedPrompts.push("Which deals need attention this week?");
  }
  if (isModuleEnabled("finance") && hasPermission("finance.read")) {
    suggestedPrompts.push("Which customers have unpaid invoices and what are our total expenses?");
  }
  if (isModuleEnabled("tasks") && hasPermission("tasks.read")) {
    suggestedPrompts.push("Show me overdue tasks across the workspace.");
  }
  if (isModuleEnabled("projects") && hasPermission("projects.read")) {
    suggestedPrompts.push("Which active projects have overdue tasks or low progress?");
  }
  suggestedPrompts.push("Summarize the key policies in our uploaded knowledge documents.");

  const submitQuestion = async (textToSend: string) => {
    if (!orgId || !textToSend.trim()) return;
    setSending(true);
    setMutationError(null);
    setStreamingText("");
    try {
      const resp = await apiStreamFetch(
        `/api/v1/organizations/${orgId}/ai/assistant/chat/stream`,
        {
          method: "POST",
          body: JSON.stringify({
            conversation_id: selectedConvId,
            message: textToSend.trim(),
            collection_id: collectionId || null,
            include_knowledge: includeKnowledge,
          }),
        }
      );

      let resolvedConvId = selectedConvId;
      const reader = resp.body?.getReader();
      if (reader) {
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";
          for (const frame of frames) {
            const eventLine = frame
              .split("\n")
              .find((l) => l.startsWith("event:"));
            const dataLine = frame
              .split("\n")
              .find((l) => l.startsWith("data:"));
            if (!dataLine) continue;
            const jsonText = dataLine.slice(5).trim();
            if (eventLine?.includes("delta")) {
              const parsed = JSON.parse(jsonText) as { text?: string };
              if (parsed.text) {
                setStreamingText((prev) => prev + parsed.text);
              }
            } else if (eventLine?.includes("done")) {
              const donePayload = JSON.parse(jsonText) as AIAssistantChatResponse;
              resolvedConvId = donePayload.conversation.id;
            }
          }
        }
      }
      setPrompt("");
      setStreamingText("");
      if (resolvedConvId && resolvedConvId !== selectedConvId) {
        setSelectedConvId(resolvedConvId);
      } else {
        await reload();
      }
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to complete AI assistant request."
      );
      setStreamingText("");
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(prompt);
  };

  const handleDeleteConv = async (convId: string) => {
    if (!orgId) return;
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/ai/conversations/${convId}`,
        { method: "DELETE" }
      );
      if (selectedConvId === convId) setSelectedConvId(null);
      await reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to delete conversation."
      );
    }
  };

  const decideAction = async (
    proposalId: string,
    decision: "approve" | "reject"
  ) => {
    if (!orgId) return;
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/ai/actions/${proposalId}/${decision}`,
        {
          method: "POST",
          body:
            decision === "reject"
              ? JSON.stringify({ reason: "Rejected from assistant thread." })
              : undefined,
        }
      );
      await reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Action decision failed."
      );
    }
  };

  const messages = data.activeDetail?.messages ?? [];

  return (
    <AppShell
      title="AI Business Assistant"
      subtitle="Permission-aware business intelligence grounded in workspace records and indexed RAG documents."
      actions={
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            setSelectedConvId(null);
            setMutationError(null);
          }}
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          New conversation
        </Button>
      }
    >
      <AISubNav />

      {data.status && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-4 py-3 text-xs">
          <div>
            <span className="font-semibold text-[var(--nbos-ink-primary)]">
              Adapter State:{" "}
            </span>
            <span className="text-[var(--nbos-ink-secondary)]">
              {data.status.message}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={data.status.configured ? "success" : "warning"}>
              LLM: {data.status.configured ? data.status.llm_model : "Unconfigured"}
            </Badge>
            <Badge tone={data.status.embedding_configured ? "success" : "neutral"}>
              Embeddings:{" "}
              {data.status.embedding_configured
                ? data.status.embedding_model
                : "Unconfigured"}
            </Badge>
          </div>
        </div>
      )}

      {(error || mutationError) && (
        <div className="mb-4">
          <ErrorState
            title="AI Assistant notice"
            message={mutationError ?? error ?? "Unexpected error"}
            onRetry={reload}
          />
        </div>
      )}

      {loading && !data.status ? (
        <LoadingState label="Loading AI workspace..." />
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Conversation History & Scope Controls */}
          <aside className="space-y-4 lg:col-span-4 xl:col-span-3">
            <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-4">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                Retrieval Controls
              </p>
              <div className="space-y-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--nbos-ink-primary)]">
                  <input
                    type="checkbox"
                    checked={includeKnowledge}
                    onChange={(e) => setIncludeKnowledge(e.target.checked)}
                  />
                  Search Knowledge Base documents (RAG)
                </label>
                {includeKnowledge && (
                  <FormField label="Collection Scope" htmlFor="ai-coll-scope">
                    <Select
                      id="ai-coll-scope"
                      value={collectionId}
                      onChange={(e) => setCollectionId(e.target.value)}
                    >
                      <option value="">All authorized collections</option>
                      {data.collections.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                )}
              </div>
            </div>

            <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-4">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                Your Conversations ({data.conversations.length})
              </p>
              {data.conversations.length === 0 ? (
                <p className="text-xs text-[var(--nbos-ink-muted)]">
                  No saved conversations yet. Your threads stay private to your
                  account.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {data.conversations.map((conv) => (
                    <li
                      key={conv.id}
                      className={`flex items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border px-2.5 py-2 text-xs ${
                        selectedConvId === conv.id
                          ? "border-[var(--nbos-accent)] bg-[var(--nbos-accent-tint)]"
                          : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedConvId(conv.id)}
                        className="flex-1 truncate text-left font-medium text-[var(--nbos-ink-primary)] cursor-pointer"
                      >
                        {conv.title}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete conversation ${conv.title}`}
                        onClick={() => void handleDeleteConv(conv.id)}
                        className="p-1 text-[var(--nbos-ink-muted)] hover:text-[var(--nbos-danger)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>

          {/* Thread & Question Composer */}
          <section className="flex flex-col justify-between rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] lg:col-span-8 xl:col-span-9">
            <div className="max-h-[600px] min-h-[360px] space-y-5 overflow-y-auto p-5">
              {messages.length === 0 && !streamingText ? (
                <div className="space-y-4 py-4">
                  <div>
                    <h2 className="text-sm font-semibold text-[var(--nbos-ink-primary)]">
                      Ask about authorized business data or uploaded documents
                    </h2>
                    <p className="mt-1 text-xs text-[var(--nbos-ink-muted)]">
                      Responses distinguish retrieved database/document evidence from
                      inferences, cite verified records, and stage mutations for
                      explicit human approval.
                    </p>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {suggestedPrompts.map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={sending}
                        onClick={() => setPrompt(q)}
                        className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] px-3 py-2.5 text-left text-xs text-[var(--nbos-ink-primary)] transition-colors hover:border-[var(--nbos-accent)] cursor-pointer"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {messages.map((m) => (
                    <article
                      key={m.id}
                      className={`rounded-[var(--nbos-radius-md)] border p-4 ${
                        m.role === "user"
                          ? "border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-2)]"
                          : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]"
                      }`}
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--nbos-ink-muted)]">
                        <span className="font-semibold uppercase tracking-[0.04em] text-[var(--nbos-ink-secondary)]">
                          {m.role === "user" ? "You" : "NBOS Intelligence"}
                        </span>
                        {m.role === "assistant" && (
                          <span className="nbos-mono">
                            {m.provider}/{m.model} · {m.latency_ms}ms ·{" "}
                            {m.input_tokens + m.output_tokens} tok
                          </span>
                        )}
                      </div>

                      <div className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--nbos-ink-primary)]">
                        {m.content}
                      </div>

                      {m.tool_calls.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--nbos-border-subtle)] pt-3">
                          {m.tool_calls.map((tc, idx) => (
                            <Badge
                              key={`${tc.tool_name}-${idx}`}
                              tone={
                                tc.status === "ok"
                                  ? "accent"
                                  : tc.status === "denied"
                                    ? "warning"
                                    : "neutral"
                              }
                            >
                              {tc.tool_name}: {tc.status}
                            </Badge>
                          ))}
                        </div>
                      )}

                      {m.citations.length > 0 && (
                        <div className="mt-3 space-y-1.5 border-t border-[var(--nbos-border-subtle)] pt-3">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                            Verified Citations ({m.citations.length})
                          </p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {m.citations.map((c, idx) => {
                              const href = citationHref(c);
                              return (
                                <div
                                  key={`${c.source_id}-${idx}`}
                                  className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-2.5 text-xs"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1 font-medium">
                                      <FileText className="h-3 w-3 shrink-0" />
                                      {href ? (
                                        <Link
                                          href={href}
                                          className="text-[var(--nbos-accent)] hover:underline"
                                        >
                                          {c.title}
                                        </Link>
                                      ) : (
                                        c.title
                                      )}
                                    </span>
                                    <Badge tone="neutral">
                                      {c.module_or_collection}
                                    </Badge>
                                  </div>
                                  <p className="mt-1 line-clamp-2 text-[11px] text-[var(--nbos-ink-muted)]">
                                    {c.page_number ? `Page ${c.page_number} · ` : ""}
                                    {c.section ? `${c.section} — ` : ""}
                                    {c.excerpt}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {m.proposed_actions.length > 0 && (
                        <div className="mt-3 space-y-2 border-t border-[var(--nbos-border-subtle)] pt-3">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                            Proposed Actions (Approval Required)
                          </p>
                          {m.proposed_actions.map((prop) => (
                            <div
                              key={prop.id}
                              className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-accent)]/40 bg-[var(--nbos-accent-tint)] p-3 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-[var(--nbos-ink-primary)]">
                                  {prop.preview_summary}
                                </span>
                                <Badge
                                  tone={
                                    prop.status === "approved_executed"
                                      ? "success"
                                      : prop.status === "pending"
                                        ? "warning"
                                        : "danger"
                                  }
                                >
                                  {prop.status}
                                </Badge>
                              </div>
                              <pre className="nbos-mono mt-2 overflow-x-auto rounded bg-[var(--nbos-surface-1)] p-2 text-[11px]">
                                {JSON.stringify(prop.arguments_json, null, 2)}
                              </pre>
                              {prop.status === "pending" && canApprove && (
                                <div className="mt-2.5 flex gap-2">
                                  <Button
                                    size="sm"
                                    onClick={() =>
                                      void decideAction(prop.id, "approve")
                                    }
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Approve & execute
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() =>
                                      void decideAction(prop.id, "reject")
                                    }
                                  >
                                    <XCircle className="h-3.5 w-3.5" />
                                    Reject
                                  </Button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </article>
                  ))}

                  {streamingText && (
                    <article className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-accent)]/40 bg-[var(--nbos-surface-1)] p-4">
                      <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--nbos-accent)]">
                        NBOS Intelligence (Streaming...)
                      </p>
                      <p className="whitespace-pre-wrap text-sm leading-relaxed">
                        {streamingText}
                      </p>
                    </article>
                  )}
                </>
              )}
            </div>

            <form
              onSubmit={handleSubmit}
              className="border-t border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-4"
            >
              <FormField label="Business Question" htmlFor="ai-prompt">
                <Textarea
                  id="ai-prompt"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Ask about CRM pipeline, unpaid invoices, overdue tasks, project delays, or uploaded documents..."
                  rows={3}
                />
              </FormField>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--nbos-ink-muted)]">
                  Strictly scoped to your tenant & RBAC permissions. Write
                  operations require approval.
                </span>
                <Button type="submit" loading={sending} disabled={!prompt.trim()}>
                  <Send className="h-3.5 w-3.5" />
                  Ask assistant
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}
    </AppShell>
  );
}
