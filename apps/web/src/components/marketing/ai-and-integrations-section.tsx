import {
  Bot,
  Check,
  Clock,
  FileSearch,
  MessageSquare,
  Plug,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

const IMPLEMENTED_AI = [
  {
    title: "Ask business questions",
    detail:
      "Streaming SSE assistant queries live CRM, ERP, Finance, Projects, and Tasks endpoints scoped to caller permissions.",
    icon: MessageSquare,
  },
  {
    title: "Retrieve business information",
    detail:
      "Permission-filtered pgvector semantic retrieval across collections and uploaded PDF, DOCX, Markdown, and TXT documents.",
    icon: FileSearch,
  },
  {
    title: "Understand performance",
    detail:
      "Deterministic server-calculated financial and operational metrics plus AI usage, token cost, and quota tracking.",
    icon: Sparkles,
  },
  {
    title: "Analyze documents",
    detail:
      "Structure-aware chunking, SHA-256 integrity, versioned reprocessing, and immediate deletion purging from vector storage.",
    icon: Bot,
  },
  {
    title: "Propose business actions",
    detail:
      "Allowlisted actions (create task, CRM follow-up, CRM interaction, project task, draft invoice) require explicit human approval.",
    icon: ShieldCheck,
  },
];

const SUPPORTED_NOW = [
  {
    name: "Google Gemini Adapter",
    type: "LLM & Embeddings",
    status: "Supported (Env Configured)",
  },
  {
    name: "OpenAI Adapter",
    type: "LLM & Embeddings",
    status: "Supported (Env Configured)",
  },
  {
    name: "PostgreSQL + pgvector",
    type: "Vector & Tenant Store",
    status: "Native Core",
  },
  {
    name: "CSV & PDF Finance Exports",
    type: "Reporting Outputs",
    status: "Native Core",
  },
];

const PLANNED_CONNECTORS = [
  {
    name: "Transactional & Inbound Email",
    protocol: "SMTP / IMAP",
    status: "Planned / Disconnected",
  },
  {
    name: "Google Calendar Sync",
    protocol: "OAuth 2.0",
    status: "Planned / Disconnected",
  },
  {
    name: "WhatsApp Business Cloud API",
    protocol: "Webhook",
    status: "Planned / Disconnected",
  },
  {
    name: "MCP External Tool Gateway",
    protocol: "Model Context Protocol",
    status: "Planned / Disconnected",
  },
];

export function AiAndIntegrationsSection() {
  return (
    <>
      {/* AI Intelligence Section */}
      <section
        id="ai"
        className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] py-16 sm:py-24"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
            <div className="space-y-4 lg:col-span-5">
              <p className="nbos-mono text-xs font-medium uppercase tracking-[0.08em] text-[var(--nbos-accent)]">
                GOVERNED AI LAYER
              </p>
              <h2 className="text-3xl font-extrabold tracking-[-0.03em] text-[var(--nbos-ink-primary)] sm:text-4xl">
                Intelligence anchored in facts, permissions, and human sign-off.
              </h2>
              <p className="text-sm leading-relaxed text-[var(--nbos-ink-secondary)]">
                NBOS separates implemented intelligence from roadmap plans.
                Every assistant turn verifies RBAC permissions on the server,
                cites real sources, and blocks unapproved mutations.
              </p>

              {/* Roadmap Distinction Box */}
              <div className="mt-6 space-y-3 rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] p-5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[var(--nbos-ink-primary)]">
                    Implemented vs. Planned Roadmap
                  </span>
                  <span className="nbos-mono text-[10px] text-[var(--nbos-ink-muted)]">
                    HONEST CAPABILITY SCOPE
                  </span>
                </div>
                <div className="space-y-2 border-t border-[var(--nbos-border-subtle)] pt-3 text-xs">
                  <div className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--nbos-success)]" />
                    <p>
                      <strong>Implemented today:</strong> Provider-independent
                      LLM/embedding adapters, RBAC-filtered RAG, SSE chat,
                      citations, SHA-256 approval-gated actions, and quota
                      governance.
                    </p>
                  </div>
                  <div className="flex items-start gap-2">
                    <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--nbos-warning)]" />
                    <p>
                      <strong>Planned roadmap (Phase 4):</strong> Validated
                      Scikit-learn pipelines for lead scoring, sales
                      forecasting, and anomaly detection when sufficient tenant
                      history exists.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3 lg:col-span-7">
              {IMPLEMENTED_AI.map((cap) => {
                const Icon = cap.icon;
                return (
                  <div
                    key={cap.title}
                    className="flex items-start gap-4 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-4 transition-colors hover:border-[var(--nbos-border-strong)]"
                  >
                    <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--nbos-tint-ice)] text-[var(--nbos-accent)]">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-[var(--nbos-ink-primary)]">
                          {cap.title}
                        </h3>
                        <span className="rounded bg-[var(--nbos-success-tint)] px-2 py-0.5 text-[10px] font-semibold text-[var(--nbos-success)]">
                          Implemented
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                        {cap.detail}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Integrations Section */}
      <section
        id="integrations"
        className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] py-16 sm:py-24"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl space-y-3">
            <p className="nbos-mono text-xs font-medium uppercase tracking-[0.08em] text-[var(--nbos-accent)]">
              INTEGRATIONS & ADAPTERS
            </p>
            <h2 className="text-3xl font-extrabold tracking-[-0.03em] text-[var(--nbos-ink-primary)] sm:text-4xl">
              Supported today, and transparently flagged when planned.
            </h2>
            <p className="text-base text-[var(--nbos-ink-secondary)]">
              Every organization workspace tracks exact connector status in the
              database—never faking live syncs until credentials and handlers
              are active.
            </p>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            {/* Supported / Native */}
            <div className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-6">
              <div className="mb-4 flex items-center justify-between border-b border-[var(--nbos-border-subtle)] pb-3">
                <h3 className="text-sm font-bold text-[var(--nbos-ink-primary)]">
                  Supported Adapters & Native Capabilities
                </h3>
                <span className="rounded-full bg-[var(--nbos-success-tint)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--nbos-success)]">
                  Active in v1
                </span>
              </div>
              <div className="divide-y divide-[var(--nbos-border-subtle)]">
                {SUPPORTED_NOW.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between gap-3 py-3.5 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[var(--nbos-ink-primary)]">
                        {item.name}
                      </p>
                      <p className="text-[var(--nbos-ink-muted)]">{item.type}</p>
                    </div>
                    <span className="nbos-mono rounded bg-[var(--nbos-tint-sage)] px-2.5 py-1 text-[11px] font-semibold text-[var(--nbos-success)]">
                      {item.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Planned / Scaffolded */}
            <div className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-6">
              <div className="mb-4 flex items-center justify-between border-b border-[var(--nbos-border-subtle)] pb-3">
                <div className="flex items-center gap-2">
                  <Plug className="h-4 w-4 text-[var(--nbos-ink-muted)]" />
                  <h3 className="text-sm font-bold text-[var(--nbos-ink-primary)]">
                    Upcoming External Connectors
                  </h3>
                </div>
                <span className="rounded-full bg-[var(--nbos-surface-2)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--nbos-ink-secondary)]">
                  Planned / Coming Soon
                </span>
              </div>
              <div className="divide-y divide-[var(--nbos-border-subtle)]">
                {PLANNED_CONNECTORS.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between gap-3 py-3.5 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[var(--nbos-ink-primary)]">
                        {item.name}
                      </p>
                      <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                        Protocol: {item.protocol}
                      </p>
                    </div>
                    <span className="nbos-mono rounded bg-[var(--nbos-warning-tint)] px-2.5 py-1 text-[11px] font-semibold text-[var(--nbos-warning)]">
                      {item.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
