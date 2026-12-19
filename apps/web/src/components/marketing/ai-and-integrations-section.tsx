"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Bot, Check, Clock, Lock, ShieldCheck } from "lucide-react";

const AI_PROMPT_EXAMPLES = [
  {
    prompt: "What needs my attention today?",
    summary:
      "2 tasks marked blocked ahead of milestone due dates, 1 invoice due in 5 days, and 1 AI follow-up action awaiting your approval.",
    citations: ["Task Queue [TSK-081]", "Finance Ledger [INV-0018]"],
    proposal: "Propose follow-up task: Confirm billing contact on Northstar Operations",
  },
  {
    prompt: "Which invoices are outstanding?",
    summary:
      "INV-0018 holds an open partial balance calculated from verified ledger entries in the Finance module.",
    citations: ["Finance Receivables [INV-0018]", "ERP Customer [C-104]"],
    proposal: "Draft reminder note for human review (no automatic email sent)",
  },
  {
    prompt: "Which projects are behind schedule?",
    summary:
      "Client Implementation Rollout sits at 75% derived completion with Role Provisioning remaining before billing handover.",
    citations: ["Project Milestones [PRJ-12]", "Task Dependencies [TSK-082]"],
    proposal: "Propose milestone status check task for Project Lead",
  },
  {
    prompt: "Which customers need follow-up?",
    summary:
      "Horizon Logistics entered Qualified stage 4 days ago without a subsequent discovery call log attached.",
    citations: ["CRM Pipeline [Horizon Logistics]", "CRM Interactions"],
    proposal: "Propose CRM follow-up task assigned to account owner",
  },
  {
    prompt: "Summarize recent business activity.",
    summary:
      "This week: 1 lead converted into an ERP Customer, 1 partial payment logged, and 3 project milestones updated in the audit log.",
    citations: ["Audit Event Stream", "CRM & Finance Records"],
    proposal: "No write action proposed — informational retrieval only",
  },
] as const;

const INTEGRATIONS_VERIFIED = [
  {
    name: "Google Gemini / OpenAI Adapters",
    detail: "Configured via server API keys with tenant token quota governance.",
    status: "Available in v1",
  },
  {
    name: "CSV & PDF Finance Exports",
    detail: "Direct ledger CSV download and formatted PDF invoice generation.",
    status: "Available in v1",
  },
  {
    name: "PGVector Knowledge Collections",
    detail: "Tenant-isolated semantic vector indexing for company documentation.",
    status: "Available in v1",
  },
] as const;

const INTEGRATIONS_PLANNED = [
  {
    name: "SMTP Transactional Email",
    detail: "Outbound invite emails and invoice dispatches (reset token currently safe-logged).",
    status: "Planned (Phase 4)",
  },
  {
    name: "Google Calendar & Communications",
    detail: "External calendar synchronization and messaging channel adapters.",
    status: "Planned (Phase 4)",
  },
  {
    name: "Pre-Built Third-Party SaaS Connectors",
    detail:
      "Turnkey OAuth SaaS integrations beyond admin-configured SSRF-guarded HTTP MCP servers.",
    status: "Planned (Phase 4)",
  },
] as const;

const SECURITY_FACTS = [
  {
    title: "Multi-Tenant UUID Scoping",
    detail:
      "Every tenant-owned SQLAlchemy query operates via TenantScopedRepository keyed directly by verified organization UUID.",
  },
  {
    title: "Argon2id & Rotating Sessions",
    detail:
      "Passwords hash with Argon2id (time_cost=3); sessions pair 15-min HS256 JWTs with SHA-256 hashed rotating refresh tokens.",
  },
  {
    title: "Origin + HMAC CSRF Verification",
    detail:
      "Cookie-backed state mutations validate Origin allowlists alongside HMAC-compared X-NBOS-CSRF request headers.",
  },
  {
    title: "Permission-Gated & Audited",
    detail:
      "Fail-closed dependencies verify 37 RBAC keys on the backend and write immutable records for role edits and access denials.",
  },
] as const;

export function AiAndIntegrationsSection() {
  const [selectedPromptIdx, setSelectedPromptIdx] = useState(0);
  const currentPrompt = AI_PROMPT_EXAMPLES[selectedPromptIdx] ?? AI_PROMPT_EXAMPLES[0];
  if (!currentPrompt) return null;

  return (
    <>
      {/* Section G — AI Intelligence */}
      <section
        id="ai-intelligence"
        aria-labelledby="ai-heading"
        className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] py-16 sm:py-24"
      >
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="nbos-label text-[var(--nbos-accent)]">NBOS Intelligence Layer</p>
              <h2 id="ai-heading" className="nbos-display-lg mt-3">
                Permission-scoped AI that cites sources and waits for approval.
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-[var(--nbos-ink-secondary)]">
                Ask practical operational questions over your workspace Knowledge Base and modules.
                Untrusted retrieved documents sit inside explicit context boundaries, and write
                proposals expire unless explicitly approved.
              </p>

              <div className="mt-6 space-y-2">
                <p className="nbos-label text-[10px] text-[var(--nbos-ink-muted)]">
                  Try Realistic Workspace Questions
                </p>
                {AI_PROMPT_EXAMPLES.map((item, idx) => {
                  const active = idx === selectedPromptIdx;
                  return (
                    <button
                      key={item.prompt}
                      type="button"
                      onClick={() => setSelectedPromptIdx(idx)}
                      className={`block w-full rounded-[var(--nbos-radius-sm)] border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                        active
                          ? "border-[var(--nbos-accent)] bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-primary)] shadow-[var(--nbos-shadow-xs)]"
                          : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]/60 text-[var(--nbos-ink-secondary)] hover:border-[var(--nbos-border-strong)]"
                      }`}
                    >
                      &ldquo;{item.prompt}&rdquo;
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4 lg:col-span-7">
              <div className="rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-bg)] p-6 text-[var(--nbos-shell-ink)] shadow-[var(--nbos-shadow-frame)]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--nbos-shell-border)] pb-3.5">
                  <div className="flex items-center gap-2">
                    <Bot className="h-4 w-4 text-[var(--nbos-accent-muted)]" aria-hidden="true" />
                    <span className="text-xs font-bold">
                      AI Assistant Preview (Illustrative Output)
                    </span>
                  </div>
                  <span className="nbos-mono rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-shell-elevated)] px-2 py-0.5 text-[10px] text-[var(--nbos-shell-muted)]">
                    SSE STREAMING · TENANT ISOLATED
                  </span>
                </div>

                <div className="mt-4 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] p-3.5 text-xs">
                  <span className="nbos-mono text-[10px] text-[var(--nbos-accent-muted)]">
                    USER QUERY:
                  </span>{" "}
                  <span className="font-semibold">&ldquo;{currentPrompt.prompt}&rdquo;</span>
                </div>

                <div className="mt-3 rounded-[var(--nbos-radius-md)] bg-[var(--nbos-surface-1)] p-4 text-[var(--nbos-ink-primary)]">
                  <p className="text-[13px] leading-relaxed text-[var(--nbos-ink-secondary)]">
                    {currentPrompt.summary}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {currentPrompt.citations.map((cite) => (
                      <span
                        key={cite}
                        className="nbos-mono rounded-[var(--nbos-radius-xs)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-tint-ice)] px-2 py-0.5 text-[10px] text-[var(--nbos-info)]"
                      >
                        {cite}
                      </span>
                    ))}
                  </div>
                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--nbos-divider)] pt-3">
                    <p className="text-[11px] font-bold text-[var(--nbos-ink-primary)]">
                      {currentPrompt.proposal}
                    </p>
                    <span className="nbos-mono inline-flex items-center gap-1 rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-warning-tint)] px-2 py-0.5 text-[10px] font-bold text-[var(--nbos-warning)]">
                      <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>Human Approval Gate</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Honest Implemented vs Planned Split */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-5">
                  <span className="rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-success-tint)] px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--nbos-success)]">
                    Implemented in v1
                  </span>
                  <ul className="mt-3 space-y-2 text-xs text-[var(--nbos-ink-secondary)]">
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--nbos-success)]" />
                      <span>PGVector SQL RAG scoped by tenant &amp; knowledge collection</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--nbos-success)]" />
                      <span>SHA-256 hash-bound action proposals expiring in 24h</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--nbos-success)]" />
                      <span>Quota ceilings enforced per organization</span>
                    </li>
                  </ul>
                </div>

                <div className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-5">
                  <span className="rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-surface-2)] px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--nbos-ink-muted)]">
                    Roadmap (Phase 4)
                  </span>
                  <ul className="mt-3 space-y-2 text-xs text-[var(--nbos-ink-secondary)]">
                    <li className="flex items-start gap-2">
                      <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--nbos-ink-muted)]" />
                      <span>External email / webhook ingestion connectors</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--nbos-ink-muted)]" />
                      <span>Validated ML demand &amp; revenue forecasting pipelines</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--nbos-ink-muted)]" />
                      <span>Turnkey OAuth external SaaS MCP app bundles</span>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section I — Integrations Directory */}
      <section
        id="integrations"
        aria-labelledby="integrations-heading"
        className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] py-16 sm:py-20"
      >
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="nbos-label text-[var(--nbos-accent)]">Integrations Transparency</p>
              <h2 id="integrations-heading" className="nbos-display-lg mt-3">
                Verified adapters today. Honest integration roadmap.
              </h2>
            </div>
            <Link
              href="/modules/ai-intelligence"
              className="inline-flex items-center gap-1 text-xs font-bold text-[var(--nbos-accent)] hover:underline"
            >
              <span>Inspect AI &amp; adapter settings</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] p-6">
              <p className="nbos-label text-[var(--nbos-success)]">Available Adapters &amp; Exports</p>
              <div className="mt-4 space-y-3">
                {INTEGRATIONS_VERIFIED.map((item) => (
                  <div
                    key={item.name}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-4"
                  >
                    <div className="max-w-md">
                      <p className="text-sm font-bold text-[var(--nbos-ink-primary)]">{item.name}</p>
                      <p className="mt-1 text-xs text-[var(--nbos-ink-secondary)]">{item.detail}</p>
                    </div>
                    <span className="rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-success-tint)] px-2 py-0.5 text-[10px] font-bold text-[var(--nbos-success)]">
                      {item.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-6">
              <p className="nbos-label text-[var(--nbos-ink-muted)]">
                Planned / Coming Soon (Not Yet Connected)
              </p>
              <div className="mt-4 space-y-3">
                {INTEGRATIONS_PLANNED.map((item) => (
                  <div
                    key={item.name}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-4"
                  >
                    <div className="max-w-md">
                      <p className="text-sm font-bold text-[var(--nbos-ink-primary)]">{item.name}</p>
                      <p className="mt-1 text-xs text-[var(--nbos-ink-secondary)]">{item.detail}</p>
                    </div>
                    <span className="rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-surface-2)] px-2 py-0.5 text-[10px] font-bold text-[var(--nbos-ink-muted)]">
                      {item.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section J — Security & Trust Dark Contrast Band */}
      <section
        id="security"
        aria-labelledby="security-heading"
        className="border-b border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-bg)] py-16 text-[var(--nbos-shell-ink)] sm:py-24"
      >
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <p className="nbos-label inline-flex items-center gap-1.5 text-[var(--nbos-accent-muted)]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Verified Security Architecture</span>
              </p>
              <h2 id="security-heading" className="mt-3 text-3xl font-extrabold tracking-tight text-[var(--nbos-shell-ink)] sm:text-4xl">
                Built around tenant isolation and fail-closed authorization.
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-[var(--nbos-shell-muted)]">
                Multi-tenant boundaries live inside our database repositories and middleware—not as
                frontend filters. NBOS states only mechanisms enforced in production code today.
              </p>
            </div>
            <Link
              href="/platform#security"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] px-4 py-2.5 text-xs font-bold text-[var(--nbos-shell-ink)] hover:border-[var(--nbos-shell-muted)]"
            >
              <span>Inspect full security architecture</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {SECURITY_FACTS.map((fact) => (
              <div
                key={fact.title}
                className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] p-5"
              >
                <h3 className="text-sm font-bold text-[var(--nbos-shell-ink)]">{fact.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-[var(--nbos-shell-muted)]">
                  {fact.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
