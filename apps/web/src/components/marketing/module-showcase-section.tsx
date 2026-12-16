"use client";

import { useState } from "react";
import {
  Bot,
  Briefcase,
  CheckCircle2,
  CheckSquare,
  FileSpreadsheet,
  FolderKanban,
  Layers,
} from "lucide-react";

type ModuleKey = "crm" | "erp" | "finance" | "projects" | "tasks" | "ai";

interface ModuleSpec {
  key: ModuleKey;
  name: string;
  tagline: string;
  description: string;
  capabilities: string[];
  dependencyNote: string;
  icon: typeof Briefcase;
}

const MODULES: ModuleSpec[] = [
  {
    key: "crm",
    name: "CRM",
    tagline: "Pipeline, Leads, Customers, Deals",
    description:
      "Capture inbound leads, track interactions, advance deals across configurable stages, and convert leads idempotently into canonical ERP customers.",
    capabilities: [
      "Configurable pipeline Kanban & deal stage transitions",
      "Lead qualification and one-click ERP customer conversion",
      "Company & contact profiles linked to operational records",
      "Shared follow-up tasks and sales activity logs",
    ],
    dependencyNote: "Depends on Tasks & ERP Core",
    icon: Briefcase,
  },
  {
    key: "erp",
    name: "ERP Core",
    tagline: "Products, Vendors, Operations, Business Records",
    description:
      "Establish your operational backbone: departments, SKU product/service catalog, atomic inventory movements, canonical customers, vendors, sales, and purchases.",
    capabilities: [
      "Product & service catalog with optional stock tracking",
      "Atomic inventory adjustments with oversell protection",
      "Canonical customer & vendor directories shared across modules",
      "Operational sales, purchases, and department records",
    ],
    dependencyNote: "Core operational foundation",
    icon: Layers,
  },
  {
    key: "finance",
    name: "Finance",
    tagline: "Invoices, Payments, Expenses, Financial Overview",
    description:
      "Track income and expenses with exact Decimal arithmetic, issue multi-line invoices, record partial payments, and export CSV or PDF records.",
    capabilities: [
      "Multi-line server-calculated invoices (INV-XXXX) with tax & discount",
      "Partial payment recording with overpayment rejection & void controls",
      "Date-range income/expense ledger and monthly trend summaries",
      "Downloadable CSV transaction exports and %PDF-1.4 invoice PDFs",
    ],
    dependencyNote: "Depends on ERP Core",
    icon: FileSpreadsheet,
  },
  {
    key: "projects",
    name: "Projects",
    tagline: "Projects, Milestones, Progress",
    description:
      "Manage client and internal delivery initiatives with object-level access roles, milestones, discussion threads, and server-derived completion metrics.",
    capabilities: [
      "Object-level project membership (lead, contributor, viewer)",
      "Milestones with open/completed status and target dates",
      "Progress percentage computed live from shared tasks & milestones",
      "Optional ERP customer link and immutable project activity history",
    ],
    dependencyNote: "Depends on Tasks",
    icon: FolderKanban,
  },
  {
    key: "tasks",
    name: "Tasks",
    tagline: "Assignments, Priorities, Team Workflow",
    description:
      "One shared execution engine connecting standalone team tasks, CRM follow-ups, and project deliverables in unified List and Kanban views.",
    capabilities: [
      "List & 5-column Kanban board views with quick status controls",
      "Priorities, due dates, overdue flagging, labels, and recurrence",
      "Cycle-guarded blocking task dependencies & comments",
      "Scoped views: All, My Tasks, Team, Overdue, Completed",
    ],
    dependencyNote: "Core operational foundation",
    icon: CheckSquare,
  },
  {
    key: "ai",
    name: "AI Intelligence",
    tagline: "Business Assistant, Knowledge Retrieval, BI, Controlled Actions",
    description:
      "Query live workspace data and uploaded company documents through permission-scoped RAG, streaming SSE answers, and approval-gated action proposals.",
    capabilities: [
      "Streaming assistant grounded in authorized workspace tables",
      "PDF, DOCX, Markdown & TXT ingestion into pgvector collections",
      "Explicit human-in-the-loop approval queue for write actions",
      "Token usage ledger, cost estimates, and organization quota limits",
    ],
    dependencyNote: "Provider-independent adapter layer",
    icon: Bot,
  },
];

export function ModuleShowcaseSection() {
  const [activeKey, setActiveKey] = useState<ModuleKey>("crm");
  const mod = MODULES.find((m) => m.key === activeKey) ?? MODULES[0];
  if (!mod) return null;

  return (
    <section
      id="modules"
      className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl space-y-3">
            <p className="nbos-mono text-xs font-medium uppercase tracking-[0.08em] text-[var(--nbos-accent)]">
              MODULAR SUITE
            </p>
            <h2 className="text-3xl font-extrabold tracking-[-0.03em] text-[var(--nbos-ink-primary)] sm:text-4xl">
              Every module purpose-built for its workflow.
            </h2>
            <p className="text-base text-[var(--nbos-ink-secondary)]">
              Enable only what your organization needs today. Expand without
              migrating data or sacrificing role boundaries.
            </p>
          </div>

          {/* Module Selector Bar */}
          <div
            role="tablist"
            aria-label="NBOS module showcase"
            className="flex flex-wrap gap-1.5 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-1.5"
          >
            {MODULES.map((m) => {
              const selected = m.key === mod.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveKey(m.key)}
                  className={`nbos-focusable rounded-[var(--nbos-radius-sm)] px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                    selected
                      ? "bg-[var(--nbos-ink-primary)] text-[var(--nbos-surface-1)]"
                      : "text-[var(--nbos-ink-secondary)] hover:text-[var(--nbos-ink-primary)]"
                  }`}
                >
                  {m.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Dedicated Module View */}
        <div className="mt-10 grid gap-8 rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] p-6 lg:grid-cols-12 lg:p-8">
          {/* Left Narrative & Real Capabilities */}
          <div className="flex flex-col justify-between space-y-6 lg:col-span-5">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-3 py-1 text-xs font-semibold text-[var(--nbos-ink-secondary)]">
                <mod.icon className="h-3.5 w-3.5 text-[var(--nbos-accent)]" />
                <span>{mod.tagline}</span>
              </div>
              <h3 className="text-2xl font-extrabold tracking-[-0.02em] text-[var(--nbos-ink-primary)] sm:text-3xl">
                {mod.name}
              </h3>
              <p className="text-sm leading-relaxed text-[var(--nbos-ink-secondary)]">
                {mod.description}
              </p>
              <ul className="space-y-2.5 pt-2">
                {mod.capabilities.map((cap) => (
                  <li
                    key={cap}
                    className="flex items-start gap-2.5 text-sm text-[var(--nbos-ink-primary)]"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--nbos-success)]" />
                    <span>{cap}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-t border-[var(--nbos-border-subtle)] pt-4">
              <span className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
                Registry Constraint: {mod.dependencyNote}
              </span>
            </div>
          </div>

          {/* Right: Tailored Product UI Preview for Active Module */}
          <div className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-5 shadow-[var(--nbos-shadow-card)] lg:col-span-7">
            <div className="mb-4 flex items-center justify-between border-b border-[var(--nbos-border-subtle)] pb-3">
              <span className="text-xs font-bold text-[var(--nbos-ink-primary)]">
                {mod.name} Workspace Preview
              </span>
              <span className="nbos-mono text-[10px] uppercase tracking-[0.06em] text-[var(--nbos-ink-muted)]">
                Module Route · /app/{mod.key === "erp" ? "erp" : mod.key}
              </span>
            </div>

            {mod.key === "crm" && (
              <div className="space-y-3">
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {[
                    {
                      stage: "Discovery",
                      deals: ["Enterprise Rollout", "Annual Renewal"],
                    },
                    {
                      stage: "Proposal",
                      deals: ["Multi-Site License"],
                    },
                    {
                      stage: "Closed Won",
                      deals: ["Platform Core Suite"],
                    },
                  ].map((col) => (
                    <div
                      key={col.stage}
                      className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-3"
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-xs font-bold">{col.stage}</span>
                        <span className="nbos-mono text-[10px] text-[var(--nbos-ink-muted)]">
                          {col.deals.length}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {col.deals.map((d) => (
                          <div
                            key={d}
                            className="rounded border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-2.5 text-xs"
                          >
                            <p className="font-semibold text-[var(--nbos-ink-primary)]">
                              {d}
                            </p>
                            <p className="mt-1 text-[10px] text-[var(--nbos-ink-muted)]">
                              Linked contact & follow-up task
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-tint-sage-border)] bg-[var(--nbos-tint-sage)] px-3.5 py-2.5 text-xs">
                  <span className="font-semibold text-[var(--nbos-success)]">
                    Lead Conversion Action
                  </span>
                  <span className="nbos-mono text-[11px] text-[var(--nbos-ink-secondary)]">
                    Creates CRMCompany + CRMContact + ERPCustomer atomically
                  </span>
                </div>
              </div>
            )}

            {mod.key === "erp" && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2.5 text-xs">
                  <div className="rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-tint-ice)] p-3">
                    <span className="text-[10px] font-semibold uppercase text-[var(--nbos-ink-muted)]">
                      Catalog
                    </span>
                    <p className="mt-1 font-bold">Products & Services</p>
                  </div>
                  <div className="rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-tint-sand)] p-3">
                    <span className="text-[10px] font-semibold uppercase text-[var(--nbos-ink-muted)]">
                      Directory
                    </span>
                    <p className="mt-1 font-bold">Customers & Vendors</p>
                  </div>
                  <div className="rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-tint-sage)] p-3">
                    <span className="text-[10px] font-semibold uppercase text-[var(--nbos-ink-muted)]">
                      Trade
                    </span>
                    <p className="mt-1 font-bold">Sales & Purchases</p>
                  </div>
                </div>
                <div className="overflow-hidden rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] text-xs">
                  <div className="grid grid-cols-4 bg-[var(--nbos-surface-2)] px-3 py-2 font-semibold text-[var(--nbos-ink-secondary)]">
                    <span>SKU</span>
                    <span>Item</span>
                    <span>Tracking</span>
                    <span className="text-right">Movement</span>
                  </div>
                  {[
                    { sku: "SRV-CORE", item: "Implementation Tier", track: "Service", mv: "Untracked" },
                    { sku: "HW-SENSOR", item: "Gateway Terminal", track: "Tracked", mv: "+/- Ledger" },
                  ].map((r) => (
                    <div
                      key={r.sku}
                      className="grid grid-cols-4 border-t border-[var(--nbos-border-subtle)] px-3 py-2.5"
                    >
                      <span className="nbos-mono">{r.sku}</span>
                      <span className="font-medium">{r.item}</span>
                      <span className="text-[var(--nbos-ink-muted)]">{r.track}</span>
                      <span className="nbos-mono text-right text-[var(--nbos-accent)]">
                        {r.mv}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {mod.key === "finance" && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2.5 text-xs">
                  <div className="rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-tint-sage)] p-3">
                    <span className="text-[10px] font-semibold uppercase text-[var(--nbos-ink-muted)]">
                      Cash Received
                    </span>
                    <p className="mt-1 font-bold text-[var(--nbos-success)]">
                      Verified Payments
                    </p>
                  </div>
                  <div className="rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-tint-ice)] p-3">
                    <span className="text-[10px] font-semibold uppercase text-[var(--nbos-ink-muted)]">
                      Total Invoiced
                    </span>
                    <p className="mt-1 font-bold">Server Totals</p>
                  </div>
                  <div className="rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-tint-sand)] p-3">
                    <span className="text-[10px] font-semibold uppercase text-[var(--nbos-ink-muted)]">
                      Receivables
                    </span>
                    <p className="mt-1 font-bold text-[var(--nbos-warning)]">
                      Overdue Tracking
                    </p>
                  </div>
                </div>
                <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="nbos-mono font-bold text-[var(--nbos-accent)]">
                      INV-0001 · Multi-line Customer Invoice
                    </span>
                    <span className="rounded bg-[var(--nbos-warning-tint)] px-2 py-0.5 text-[10px] font-semibold text-[var(--nbos-warning)]">
                      partially paid
                    </span>
                  </div>
                  <p className="mt-2 text-[var(--nbos-ink-secondary)]">
                    Supports partial payment installments, automatic income ledger
                    recording, void guards (`409` if paid), and pure-Python PDF download.
                  </p>
                </div>
              </div>
            )}

            {mod.key === "projects" && (
              <div className="space-y-3">
                <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[var(--nbos-ink-primary)]">
                      PRJ-101 · Unified Operations Rollout
                    </span>
                    <span className="nbos-mono font-bold text-[var(--nbos-accent)]">
                      Server-Derived Progress %
                    </span>
                  </div>
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--nbos-surface-2)]">
                    <div className="h-full w-2/3 rounded-full bg-[var(--nbos-accent)]" />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-2.5">
                      <p className="font-semibold">Milestones</p>
                      <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                        Open / Completed toggle
                      </p>
                    </div>
                    <div className="rounded border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-2.5">
                      <p className="font-semibold">Project Members</p>
                      <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                        Lead · Contributor · Viewer
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {mod.key === "tasks" && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {["All Tasks", "My Tasks", "Team", "Overdue", "Completed"].map(
                    (tab, idx) => (
                      <span
                        key={tab}
                        className={`rounded-[var(--nbos-radius-sm)] px-2.5 py-1 font-semibold ${
                          idx === 0
                            ? "bg-[var(--nbos-ink-primary)] text-[var(--nbos-surface-1)]"
                            : "bg-[var(--nbos-surface-2)] text-[var(--nbos-ink-secondary)]"
                        }`}
                      >
                        {tab}
                      </span>
                    )
                  )}
                </div>
                <div className="divide-y divide-[var(--nbos-border-subtle)] rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] text-xs">
                  {[
                    { title: "Finalize vendor onboarding checklist", origin: "ERP", status: "in progress" },
                    { title: "Prepare CRM proposal follow-up", origin: "CRM", status: "todo" },
                    { title: "Complete UAT milestone verification", origin: "Projects", status: "in review" },
                  ].map((t) => (
                    <div key={t.title} className="flex items-center justify-between p-3">
                      <div>
                        <p className="font-semibold">{t.title}</p>
                        <p className="nbos-mono text-[10px] text-[var(--nbos-ink-muted)]">
                          Origin: {t.origin} · Dependencies & comments attached
                        </p>
                      </div>
                      <span className="rounded bg-[var(--nbos-accent-tint)] px-2 py-0.5 text-[10px] font-semibold text-[var(--nbos-accent)]">
                        {t.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {mod.key === "ai" && (
              <div className="space-y-3">
                <div className="rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-shell-bg)] p-4 text-xs text-[var(--nbos-shell-ink)]">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">AI Business Assistant</span>
                    <span className="nbos-mono text-[10px] text-[var(--nbos-accent-muted)]">
                      SSE STREAMING · RBAC SCOPED
                    </span>
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-[var(--nbos-shell-muted)]">
                    Retrieves authorized database records & matching pgvector
                    document chunks, surfaces clickable citations, and routes any
                    requested mutation through the Approval Queue.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-3">
                    <p className="font-bold">Knowledge Base</p>
                    <p className="mt-1 text-[11px] text-[var(--nbos-ink-muted)]">
                      PDF, DOCX, MD, TXT chunking & permission-gated retrieval
                    </p>
                  </div>
                  <div className="rounded border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-3">
                    <p className="font-bold">Usage & Quotas</p>
                    <p className="mt-1 text-[11px] text-[var(--nbos-ink-muted)]">
                      Daily request caps, monthly token limits & audit trail
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
