"use client";

import { useState } from "react";
import {
  ArrowRight,
  Bot,
  Briefcase,
  CheckSquare,
  FileSpreadsheet,
  FolderKanban,
  Layers,
  Lock,
} from "lucide-react";

interface SystemNode {
  id: string;
  label: string;
  role: string;
  connectsTo: string[];
  flowSummary: string;
  guarantees: string[];
  icon: typeof Briefcase;
}

const SYSTEM_NODES: SystemNode[] = [
  {
    id: "crm",
    label: "CRM",
    role: "Revenue & Relationships",
    connectsTo: ["ERP Core", "Shared Tasks", "AI Intelligence"],
    flowSummary:
      "Qualified leads convert transactionally into canonical ERP Customers, CRM Companies, and Contacts while spawning shared follow-up tasks.",
    guarantees: [
      "Idempotent lead conversion prevents duplicate ERP customers",
      "Pipeline stage transitions verified on the server",
      "Shared task & interaction timeline on every lead and deal",
    ],
    icon: Briefcase,
  },
  {
    id: "erp",
    label: "ERP Core",
    role: "Canonical Master Data",
    connectsTo: ["CRM", "Finance", "Projects"],
    flowSummary:
      "Maintains single-source-of-truth Customers, Vendors, Products/Services, Departments, and atomic Stock Movements shared across modules.",
    guarantees: [
      "Transactional inventory deductions block negative overselling",
      "Canonical customers linked directly to CRM deals and Finance invoices",
      "Operational sales and purchase logs integrated with stock ledger",
    ],
    icon: Layers,
  },
  {
    id: "finance",
    label: "Finance",
    role: "Ledger & Billing Control",
    connectsTo: ["ERP Core", "AI Intelligence"],
    flowSummary:
      "Issues server-calculated multi-line invoices against ERP customers, records partial payments into the income ledger, and exports CSV/PDF.",
    guarantees: [
      "Exact Decimal arithmetic with server-side line & tax calculation",
      "Distinguishes Cash Received vs. Total Invoiced vs. Outstanding Balance",
      "Overpayment and voiding safeguards enforced by backend rules",
    ],
    icon: FileSpreadsheet,
  },
  {
    id: "projects",
    label: "Projects",
    role: "Execution & Milestones",
    connectsTo: ["Shared Tasks", "ERP Core", "AI Intelligence"],
    flowSummary:
      "Coordinates client or internal delivery with object-level member roles, milestones, and progress percentages derived directly from Tasks.",
    guarantees: [
      "Object-level project membership (lead, contributor, viewer)",
      "Server-derived progress % across tasks and milestones",
      "Direct customer linkage to ERP Core directory",
    ],
    icon: FolderKanban,
  },
  {
    id: "tasks",
    label: "Tasks",
    role: "Shared Operational Backbone",
    connectsTo: ["CRM", "Projects", "AI Intelligence"],
    flowSummary:
      "One task engine serving personal work, team queues, CRM follow-ups, and Project deliverables with dependencies and activity logs.",
    guarantees: [
      "Cycle-guarded blocking task dependencies",
      "Unified views: All, My Tasks, Team, Overdue, Completed",
      "List and Kanban modes synced to the same source records",
    ],
    icon: CheckSquare,
  },
  {
    id: "ai",
    label: "AI Intelligence",
    role: "Governed Reasoning Layer",
    connectsTo: ["CRM", "ERP Core", "Finance", "Projects", "Tasks"],
    flowSummary:
      "Reads across authorized modules and RBAC-filtered pgvector documents, returning citations and staging write proposals for human approval.",
    guarantees: [
      "Never fabricates data or bypasses module/RBAC permissions",
      "SHA-256 payload binding and expiry on every proposed action",
      "Transparently reports unconfigured state when API keys are absent",
    ],
    icon: Bot,
  },
];

export function ConnectedSystemSection() {
  const [selectedId, setSelectedId] = useState<string>("crm");
  const current =
    SYSTEM_NODES.find((n) => n.id === selectedId) ?? SYSTEM_NODES[0];
  if (!current) return null;

  return (
    <section
      id="product"
      className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl space-y-3">
          <p className="nbos-mono text-xs font-medium uppercase tracking-[0.08em] text-[var(--nbos-accent)]">
            CONNECTED OPERATING ARCHITECTURE
          </p>
          <h2 className="text-3xl font-extrabold tracking-[-0.03em] text-[var(--nbos-ink-primary)] sm:text-4xl">
            One platform. Every business. Its own operating system.
          </h2>
          <p className="text-base leading-relaxed text-[var(--nbos-ink-secondary)]">
            Instead of syncing disconnected SaaS tools with fragile webhooks,
            NBOS runs every department on one shared, tenant-isolated database
            spine. Inspect how each module connects:
          </p>
        </div>

        {/* Asymmetric Interactive Architecture Layout */}
        <div className="mt-12 grid gap-8 lg:grid-cols-12 lg:items-start">
          {/* Left: Core Workspace Hub + Orbital Module Selector */}
          <div className="rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-6 shadow-[var(--nbos-shadow-card)] lg:col-span-7">
            {/* Core Workspace Spine Banner */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--nbos-radius-md)] bg-[var(--nbos-shell-bg)] px-5 py-4 text-[var(--nbos-shell-ink)]">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--nbos-shell-badge-bg)] text-[var(--nbos-shell-badge-ink)]">
                  <Lock className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-bold">
                    NBOS Core Workspace Spine
                  </p>
                  <p className="text-xs text-[var(--nbos-shell-muted)]">
                    Multi-Tenant UUID Isolation · RBAC Matrix · Module Registry · Immutable Audit Log
                  </p>
                </div>
              </div>
              <span className="nbos-mono rounded-full border border-[var(--nbos-shell-border)] px-2.5 py-1 text-[10px] text-[var(--nbos-accent-muted)]">
                SERVER-ENFORCED
              </span>
            </div>

            {/* Connector lines visual */}
            <div className="my-3 flex justify-around px-6" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-5 w-px bg-[var(--nbos-border-strong)]"
                />
              ))}
            </div>

            {/* Connected Module Nodes */}
            <div className="grid gap-3 sm:grid-cols-2">
              {SYSTEM_NODES.map((node) => {
                const Icon = node.icon;
                const active = node.id === current.id;
                const isLinked = current.connectsTo.includes(node.label);
                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => setSelectedId(node.id)}
                    className={`nbos-focusable flex items-start justify-between gap-3 rounded-[var(--nbos-radius-md)] border p-4 text-left transition-all cursor-pointer ${
                      active
                        ? "border-[var(--nbos-accent)] bg-[var(--nbos-tint-ice)] shadow-[0_2px_8px_rgba(29,78,216,0.12)]"
                        : isLinked
                          ? "border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)]"
                          : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/70 hover:bg-[var(--nbos-surface-1)]"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] ${
                          active
                            ? "bg-[var(--nbos-accent)] text-[var(--nbos-accent-contrast)]"
                            : "bg-[var(--nbos-surface-2)] text-[var(--nbos-ink-primary)]"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-sm font-bold text-[var(--nbos-ink-primary)]">
                          {node.label}
                        </p>
                        <p className="text-xs text-[var(--nbos-ink-muted)]">
                          {node.role}
                        </p>
                      </div>
                    </div>
                    {active ? (
                      <span className="nbos-mono rounded bg-[var(--nbos-accent)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--nbos-accent-contrast)]">
                        ACTIVE
                      </span>
                    ) : isLinked ? (
                      <span className="nbos-mono rounded bg-[var(--nbos-surface-2)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--nbos-ink-secondary)]">
                        LINKED
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Live Data Flow & Architectural Contract Inspector */}
          <div className="rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-6 shadow-[var(--nbos-shadow-card)] lg:col-span-5">
            <div className="flex items-center justify-between border-b border-[var(--nbos-border-subtle)] pb-4">
              <div>
                <span className="nbos-mono text-[11px] uppercase tracking-[0.06em] text-[var(--nbos-ink-muted)]">
                  MODULE DATA FLOW
                </span>
                <h3 className="mt-1 text-xl font-extrabold tracking-[-0.02em] text-[var(--nbos-ink-primary)]">
                  {current.label} — {current.role}
                </h3>
              </div>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[var(--nbos-ink-secondary)]">
              {current.flowSummary}
            </p>

            <div className="mt-5">
              <p className="nbos-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--nbos-ink-muted)]">
                Direct Cross-Module Exchanges
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {current.connectsTo.map((target) => (
                  <span
                    key={target}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--nbos-tint-ice-border)] bg-[var(--nbos-tint-ice)] px-3 py-1 text-xs font-semibold text-[var(--nbos-accent)]"
                  >
                    <ArrowRight className="h-3 w-3" />
                    {target}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-6 space-y-2.5 border-t border-[var(--nbos-border-subtle)] pt-5">
              <p className="nbos-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--nbos-ink-muted)]">
                Verified Backend Guarantees
              </p>
              {current.guarantees.map((item) => (
                <div
                  key={item}
                  className="flex items-start gap-2.5 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-bg-canvas)] px-3.5 py-2.5 text-xs text-[var(--nbos-ink-primary)]"
                >
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--nbos-success)]" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
