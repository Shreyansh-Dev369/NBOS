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
import { ModuleAccessGuard } from "@/components/modules/module-shared";
import { AISubNav } from "@/components/ai/ai-subnav";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormField, Input, Select, Textarea } from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch, apiStreamFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  AIAgentSpecRead,
  AIAssistantChatResponse,
  AICitationRead,
  AIConversationDetailRead,
  AIConversationRead,
  AIKnowledgeCollectionRead,
  AIModelConfigRead,
  AIProviderStatusRead,
} from "@/lib/types";

interface AssistantBundle {
  status: AIProviderStatusRead | null;
  conversations: AIConversationRead[];
  collections: AIKnowledgeCollectionRead[];
  agents: AIAgentSpecRead[];
  models: AIModelConfigRead[];
  activeDetail: AIConversationDetailRead | null;
}

const INITIAL_BUNDLE: AssistantBundle = {
  status: null,
  conversations: [],
  collections: [],
  agents: [],
  models: [],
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
  const { activeMembership } = useAuth();
  return (
    <ModuleAccessGuard
      moduleCode="ai_assistant"
      moduleName="AI Business Assistant"
      permission="ai.use"
      loadingLabel="Loading AI Business Assistant..."
    >
      <AIAssistantInner key={activeMembership?.organization_id ?? "none"} />
    </ModuleAccessGuard>
  );
}

function AIAssistantInner() {
  const { activeMembership, hasPermission, isModuleEnabled } = useAuth();
  const orgId = activeMembership?.organization_id;
  const canApprove = hasPermission("ai.approve");

  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [collectionId, setCollectionId] = useState("");
  const [includeKnowledge, setIncludeKnowledge] = useState(true);
  const [agentCode, setAgentCode] = useState("");
  const [modelId, setModelId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [prompt, setPrompt] = useState("");
  const [streamingText, setStreamingText] = useState("");
  const [sending, setSending] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<AssistantBundle>(
    async () => {
      const [status, conversations, collections, agents, models] =
        await Promise.all([
          apiFetch<AIProviderStatusRead>(
            `/api/v1/organizations/${orgId}/ai/status`
          ),
          apiFetch<AIConversationRead[]>(
            `/api/v1/organizations/${orgId}/ai/conversations`
          ),
          apiFetch<AIKnowledgeCollectionRead[]>(
            `/api/v1/organizations/${orgId}/ai/collections`
          ),
          apiFetch<AIAgentSpecRead[]>(
            `/api/v1/organizations/${orgId}/ai/agents`
          ).catch(() => [] as AIAgentSpecRead[]),
          apiFetch<AIModelConfigRead[]>(
            `/api/v1/organizations/${orgId}/ai/models`
          ).catch(() => [] as AIModelConfigRead[]),
        ]);
      const targetId = selectedConvId;
      const activeDetail = targetId
        ? await apiFetch<AIConversationDetailRead>(
            `/api/v1/organizations/${orgId}/ai/conversations/${targetId}`
          ).catch(() => null)
        : null;
      return {
        status,
        conversations,
        collections,
        agents: Array.isArray(agents) ? agents : [],
        models: Array.isArray(models) ? models : [],
        activeDetail,
      };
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
    suggestedPrompts.push(
      "Which customers have unpaid invoices and what are our total expenses?"
    );
  }
  if (isModuleEnabled("tasks") && hasPermission("tasks.read")) {
    suggestedPrompts.push("Show me overdue tasks across the workspace.");
  }
  if (isModuleEnabled("projects") && hasPermission("projects.read")) {
    suggestedPrompts.push(
      "Which active projects have overdue tasks or low progress?"
    );
  }
  suggestedPrompts.push(
    "Summarize the key policies in our uploaded knowledge documents."
  );

  const submitQuestion = async (textToSend: string) => {
    if (!orgId || textToSend.trim().length < 2) return;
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
            agent_code: agentCode || null,
            model_id: modelId || null,
            date_from: dateFrom || null,
            date_to: dateTo || null,
          }),
        }
      );

      let resolvedConvId = selectedConvId;
      const processSseFrame = (frame: string) => {
        const eventLine = frame
          .split("\n")
          .find((l) => l.startsWith("event:"));
        const dataLine = frame
          .split("\n")
          .find((l) => l.startsWith("data:"));
        if (!dataLine) return;
        const jsonText = dataLine.slice(5).trim();
        if (eventLine?.includes("error")) {
          let errMsg = "AI assistant stream returned an error.";
          try {
            const errObj = JSON.parse(jsonText) as { error?: string; message?: string };
            errMsg = errObj.error || errObj.message || errMsg;
          } catch {
            if (jsonText) errMsg = jsonText;
          }
          throw new ApiClientError(errMsg, { status: 502, code: "ai_stream_error" });
        } else if (eventLine?.includes("delta")) {
          const parsed = JSON.parse(jsonText) as { text?: string };
          if (parsed.text) {
            setStreamingText((prev) => prev + parsed.text);
          }
        } else if (eventLine?.includes("done")) {
          const donePayload = JSON.parse(jsonText) as AIAssistantChatResponse;
          resolvedConvId = donePayload.conversation.id;
        }
      };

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
            processSseFrame(frame);
          }
        }
        if (buffer.trim()) {
          processSseFrame(buffer);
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
        err instanceof ApiClientError ? err.message : "Action decision failed."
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
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-tint-ice-border)] bg-[var(--nbos-tint-ice)] px-4 py-3 text-xs">
          <div>
            <span className="font-bold text-[var(--nbos-ink-primary)]">
              Adapter State:{" "}
            </span>
            <span className="text-[var(--nbos-ink-secondary)]">
              {data.status.message}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
            <PagePanel title="Retrieval Controls">
              <div className="space-y-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--nbos-ink-primary)]">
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
                {data.agents.length > 0 && (
                  <FormField label="Specialist Agent Persona" htmlFor="ai-agent-mode">
                    <Select
                      id="ai-agent-mode"
                      value={agentCode}
                      onChange={(e) => setAgentCode(e.target.value)}
                    >
                      <option value="">General NBOS Assistant</option>
                      {data.agents.map((a) => (
                        <option
                          key={a.agent_code}
                          value={a.agent_code}
                          disabled={!a.caller_authorized}
                        >
                          {a.name}
                          {!a.caller_authorized ? " (restricted)" : ""}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                )}
                {data.models.some(
                  (m) => m.capability === "chat" && m.is_enabled && m.configured_in_env
                ) && (
                  <FormField label="Chat Model" htmlFor="ai-model-select">
                    <Select
                      id="ai-model-select"
                      value={modelId}
                      onChange={(e) => setModelId(e.target.value)}
                    >
                      <option value="">Tenant default model</option>
                      {data.models
                        .filter(
                          (m) => m.capability === "chat" && m.is_enabled && m.configured_in_env
                        )
                        .map((m) => (
                          <option key={m.model_id} value={m.model_id}>
                            {m.display_name} ({m.provider})
                          </option>
                        ))}
                    </Select>
                  </FormField>
                )}
                <div className="space-y-3">
                  <FormField label="From Date" htmlFor="ai-date-from">
                    <Input
                      id="ai-date-from"
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                    />
                  </FormField>
                  <FormField label="To Date" htmlFor="ai-date-to">
                    <Input
                      id="ai-date-to"
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                    />
                  </FormField>
                </div>
              </div>
            </PagePanel>

            <PagePanel title={`Your Conversations (${data.conversations.length})`}>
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
                      className={`flex items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border px-2.5 py-2 text-xs transition-colors ${
                        selectedConvId === conv.id
                          ? "border-[var(--nbos-accent)] bg-[var(--nbos-tint-ice)]"
                          : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/60"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedConvId(conv.id)}
                        className="flex-1 truncate text-left font-semibold text-[var(--nbos-ink-primary)] cursor-pointer"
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
            </PagePanel>
          </aside>

          {/* Thread & Question Composer */}
          <section className="flex flex-col justify-between overflow-hidden rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] shadow-[var(--nbos-shadow-card)] lg:col-span-8 xl:col-span-9">
            <div className="max-h-[600px] min-h-[380px] space-y-5 overflow-y-auto p-5 sm:p-6">
              {messages.length === 0 && !streamingText ? (
                <div className="space-y-5 py-4">
                  <div>
                    <h2 className="text-base font-bold text-[var(--nbos-ink-primary)]">
                      Ask about authorized business data or uploaded documents
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--nbos-ink-muted)]">
                      Responses distinguish retrieved database/document evidence
                      from inferences, cite verified records, and stage mutations
                      for explicit human approval.
                    </p>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {suggestedPrompts.map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={sending}
                        onClick={() => setPrompt(q)}
                        className="nbos-focusable rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] px-3.5 py-3 text-left text-xs font-medium text-[var(--nbos-ink-primary)] transition-colors hover:border-[var(--nbos-accent)] hover:bg-[var(--nbos-tint-ice)] cursor-pointer"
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
                      className={`rounded-[var(--nbos-radius-md)] border p-4 sm:p-5 ${
                        m.role === "user"
                          ? "border-[var(--nbos-tint-ice-border)] bg-[var(--nbos-tint-ice)]"
                          : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]"
                      }`}
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--nbos-ink-muted)]">
                        <span className="font-bold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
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
                          <p className="text-[11px] font-bold uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                            Verified Citations ({m.citations.length})
                          </p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {m.citations.map((c, idx) => {
                              const href = citationHref(c);
                              return (
                                <div
                                  key={`${c.source_id}-${idx}`}
                                  className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-2.5 text-xs"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1 font-semibold">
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
                          <p className="text-[11px] font-bold uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                            Proposed Actions (Approval Required)
                          </p>
                          {m.proposed_actions.map((prop) => (
                            <div
                              key={prop.id}
                              className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-accent)]/40 bg-[var(--nbos-accent-tint)] p-3 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-[var(--nbos-ink-primary)]">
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
                              <pre className="nbos-mono mt-2 overflow-x-auto rounded bg-[var(--nbos-surface-1)] p-2.5 text-[11px]">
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
                      <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.04em] text-[var(--nbos-accent)]">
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
              className="border-t border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-4 sm:p-5"
            >
              <FormField label="Business Question" htmlFor="ai-prompt">
                <Textarea
                  id="ai-prompt"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Ask about CRM pipeline, unpaid invoices, overdue tasks, project delays, or uploaded documents..."
                  minLength={2}
                  rows={3}
                />
              </FormField>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--nbos-ink-muted)]">
                  Strictly scoped to your tenant &amp; RBAC permissions. Write
                  operations require approval (min 2 characters).
                </span>
                <Button
                  type="submit"
                  loading={sending}
                  disabled={prompt.trim().length < 2}
                >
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
