"use client";

import {
  Bot,
  Briefcase,
  CheckCircle2,
  CreditCard,
  Database,
  FileSpreadsheet,
  FolderKanban,
  Layers,
  Lock,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { NbosMark } from "@/components/brand";
import type { ModuleSlug } from "@/data/marketing/modules-catalog";

export function PreviewTag({ label = "Illustrative UI Preview" }: { label?: string }) {
  return (
    <span className="nbos-mono inline-flex items-center gap-1 rounded-[var(--nbos-radius-xs)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[var(--nbos-ink-muted)]">
      {label}
    </span>
  );
}

/**
 * Editorial asymmetric hero composition uniting a main NBOS Workspace Shell
 * frame with layered CRM, Finance, Project/Task, and AI preview surfaces.
 */
export function HeroWorkspaceComposition() {
  return (
    <div
      className="relative mx-auto w-full max-w-[600px] lg:max-w-none"
      aria-label="Illustrative NBOS connected workspace interface composition"
    >
      {/* Subtle architectural backing grid accent */}
      <div
        className="pointer-events-none absolute -right-4 -top-4 bottom-6 left-8 rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-tint-slate)]/60"
        aria-hidden="true"
      />

      {/* Primary Workspace Application Shell (inspired by Ref 2 inner application anatomy) */}
      <div className="relative overflow-hidden rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-shell-bg)] shadow-[var(--nbos-shadow-frame)]">
        {/* Top chrome bar */}
        <div className="flex items-center justify-between border-b border-[var(--nbos-shell-border)] px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-shell-badge-bg)]">
              <NbosMark size={14} surface="light" />
            </span>
            <span className="text-[12px] font-bold tracking-tight text-[var(--nbos-shell-ink)]">
              Workspace Overview
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="nbos-mono rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-shell-elevated)] px-2 py-0.5 text-[10px] text-[var(--nbos-shell-muted)]">
              SAMPLE WORKSPACE · V1
            </span>
          </div>
        </div>

        {/* Split dark icon rail + crisp alabaster workspace canvas */}
        <div className="flex min-h-[340px]">
          <aside
            className="hidden w-12 shrink-0 flex-col items-center gap-3 border-r border-[var(--nbos-shell-border)] py-4 sm:flex"
            aria-hidden="true"
          >
            {[
              { icon: Layers, active: true },
              { icon: Briefcase, active: false },
              { icon: Database, active: false },
              { icon: CreditCard, active: false },
              { icon: FolderKanban, active: false },
              { icon: Bot, active: false },
            ].map((item, idx) => {
              const Icon = item.icon;
              return (
                <span
                  key={idx}
                  className={`flex h-7 w-7 items-center justify-center rounded-[var(--nbos-radius-sm)] ${
                    item.active
                      ? "bg-[var(--nbos-shell-active)] text-[var(--nbos-shell-ink)]"
                      : "text-[var(--nbos-shell-muted)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
              );
            })}
          </aside>

          {/* Clean Light Workspace Surface */}
          <div className="flex-1 bg-[var(--nbos-surface-1)] p-4 sm:p-5 lg:pb-10">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--nbos-divider)] pb-3">
              <div>
                <p className="nbos-label text-[9.5px] text-[var(--nbos-ink-muted)]">
                  Unified Operations Ledger
                </p>
                <p className="mt-0.5 text-sm font-bold text-[var(--nbos-ink-primary)]">
                  Northstar Fabrication (Illustrative)
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-[var(--nbos-radius-full)] bg-[var(--nbos-success-tint)] px-2.5 py-0.5 text-[10.5px] font-semibold text-[var(--nbos-success)]">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                <span>6 Modules Active</span>
              </span>
            </div>

            {/* Curated Soft Tinted Metric Strip (matching Prompt 01 design language) */}
            <div className="mt-3.5 grid grid-cols-3 gap-2.5">
              <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-tint-ice-border)] bg-[var(--nbos-tint-ice)] p-2.5">
                <p className="text-[10px] font-semibold text-[var(--nbos-ink-muted)]">Billed Ledger</p>
                <p className="nbos-num mt-1 text-sm font-extrabold text-[var(--nbos-ink-primary)]">
                  $48,200
                </p>
                <p className="mt-0.5 text-[10px] font-medium text-[var(--nbos-info)]">
                  4 issued invoices
                </p>
              </div>
              <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-tint-sage-border)] bg-[var(--nbos-tint-sage)] p-2.5">
                <p className="text-[10px] font-semibold text-[var(--nbos-ink-muted)]">Active Pipeline</p>
                <p className="nbos-num mt-1 text-sm font-extrabold text-[var(--nbos-ink-primary)]">
                  9 Deals
                </p>
                <p className="mt-0.5 text-[10px] font-medium text-[var(--nbos-success)]">
                  3 ERP linked
                </p>
              </div>
              <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-tint-sand-border)] bg-[var(--nbos-tint-sand)] p-2.5">
                <p className="text-[10px] font-semibold text-[var(--nbos-ink-muted)]">Project Tasks</p>
                <p className="nbos-num mt-1 text-sm font-extrabold text-[var(--nbos-ink-primary)]">
                  18 / 24
                </p>
                <p className="mt-0.5 text-[10px] font-medium text-[var(--nbos-warning)]">
                  75% derived
                </p>
              </div>
            </div>

            {/* Relational Workflow Feed inside Overview */}
            <div className="mt-3.5 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold text-[var(--nbos-ink-primary)]">
                  Cross-Module Record Continuity
                </p>
                <span className="nbos-mono text-[10px] text-[var(--nbos-ink-muted)]">
                  TENANT SCOPED
                </span>
              </div>
              <div className="mt-2.5 space-y-2 text-[11px]">
                <div className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-2.5 py-1.5">
                  <div className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--nbos-accent)]" />
                    <span className="font-semibold text-[var(--nbos-ink-primary)]">
                      CRM Lead → ERP Customer #C-104
                    </span>
                  </div>
                  <span className="nbos-mono text-[10px] text-[var(--nbos-accent)]">Linked</span>
                </div>
                <div className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-2.5 py-1.5">
                  <div className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--nbos-success)]" />
                    <span className="font-semibold text-[var(--nbos-ink-primary)]">
                      INV-0018 · Milestone Retainer
                    </span>
                  </div>
                  <span className="nbos-mono text-[10px] text-[var(--nbos-success)]">
                    Partial Paid
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Asymmetric Floating Layer Strip (overlaps cleanly on desktop, stacks gracefully on small viewports) */}
      <div className="relative z-10 mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:-mt-6 lg:px-4">
        <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-3.5 shadow-[var(--nbos-shadow-card)]">
          <div className="flex items-center justify-between">
            <span className="nbos-label text-[10px] text-[var(--nbos-accent)]">
              Finance · Server Ledger
            </span>
            <span className="nbos-mono text-[10px] text-[var(--nbos-ink-muted)]">INV-0018</span>
          </div>
          <p className="mt-1.5 text-[12.5px] font-bold text-[var(--nbos-ink-primary)]">
            Tax &amp; Balance Verified
          </p>
          <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--nbos-ink-secondary)]">
            <span>Subtotal + Tax</span>
            <span className="nbos-mono font-semibold text-[var(--nbos-ink-primary)]">
              $12,400.00
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--nbos-surface-sunken)]">
            <div className="h-full w-2/3 rounded-full bg-[var(--nbos-success)]" />
          </div>
        </div>

        <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] p-3.5 text-[var(--nbos-shell-ink)] shadow-[var(--nbos-shadow-card)]">
          <div className="flex items-center justify-between">
            <span className="nbos-label inline-flex items-center gap-1 text-[10px] text-[var(--nbos-accent-muted)]">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              <span>AI Governance Queue</span>
            </span>
            <span className="nbos-mono text-[10px] text-[var(--nbos-shell-muted)]">PENDING</span>
          </div>
          <p className="mt-1.5 text-[12.5px] font-bold text-[var(--nbos-shell-ink)]">
            Propose Follow-up Task
          </p>
          <p className="mt-1 text-[11px] leading-snug text-[var(--nbos-shell-muted)]">
            Requires explicit <code className="nbos-mono text-[10px]">ai.approve</code> confirmation
            before creating database record.
          </p>
        </div>
      </div>
    </div>
  );
}

export function CrmPipelinePreview() {
  const columns = [
    {
      stage: "Qualified",
      count: 2,
      deals: [
        { name: "Horizon Logistics", value: "$18,000", tag: "ERP Linked" },
        { name: "Kestrel Retail", value: "$9,500", tag: "Lead #42" },
      ],
    },
    {
      stage: "Proposal",
      count: 1,
      deals: [{ name: "Northstar Ops", value: "$32,000", tag: "ERP #C-104" }],
    },
    {
      stage: "Closed Won",
      count: 1,
      deals: [{ name: "Vanguard Systems", value: "$24,500", tag: "Invoice Ready" }],
    },
  ];

  return (
    <div className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-4 shadow-[var(--nbos-shadow-card)] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--nbos-divider)] pb-3">
        <div className="flex items-center gap-2">
          <Briefcase className="h-4 w-4 text-[var(--nbos-accent)]" aria-hidden="true" />
          <span className="text-xs font-bold text-[var(--nbos-ink-primary)]">
            CRM Deal Pipeline
          </span>
        </div>
        <PreviewTag label="Sample Pipeline" />
      </div>

      <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {columns.map((col) => (
          <div
            key={col.stage}
            className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[var(--nbos-ink-primary)]">
                {col.stage}
              </span>
              <span className="nbos-mono rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-surface-1)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--nbos-ink-muted)]">
                {col.count}
              </span>
            </div>
            <div className="mt-2 space-y-2">
              {col.deals.map((deal) => (
                <div
                  key={deal.name}
                  className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-2.5"
                >
                  <p className="text-[11.5px] font-bold text-[var(--nbos-ink-primary)]">
                    {deal.name}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between text-[10.5px]">
                    <span className="nbos-num font-semibold text-[var(--nbos-ink-secondary)]">
                      {deal.value}
                    </span>
                    <span className="rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-tint-ice)] px-1.5 py-0.5 text-[9.5px] font-semibold text-[var(--nbos-info)]">
                      {deal.tag}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ErpCatalogPreview() {
  const items = [
    { sku: "SKU-SVC-101", name: "Implementation Retainer", stock: "Service", status: "Active" },
    { sku: "SKU-HW-204", name: "Industrial Gateway Unit", stock: "42 units", status: "In Stock" },
    { sku: "SKU-HW-209", name: "Rack Telemetry Sensor", stock: "8 units", status: "Low Threshold" },
  ];

  return (
    <div className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-4 shadow-[var(--nbos-shadow-card)] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--nbos-divider)] pb-3">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-[var(--nbos-accent)]" aria-hidden="true" />
          <span className="text-xs font-bold text-[var(--nbos-ink-primary)]">
            ERP Core Catalog &amp; Stock Ledger
          </span>
        </div>
        <PreviewTag label="Sample Catalog" />
      </div>

      <div className="mt-3.5 space-y-2">
        {items.map((item) => (
          <div
            key={item.sku}
            className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] px-3 py-2.5 text-[11.5px]"
          >
            <div>
              <span className="nbos-mono text-[10px] font-semibold text-[var(--nbos-ink-muted)]">
                {item.sku}
              </span>
              <p className="font-bold text-[var(--nbos-ink-primary)]">{item.name}</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="nbos-num font-semibold text-[var(--nbos-ink-secondary)]">
                {item.stock}
              </span>
              <span
                className={`rounded-[var(--nbos-radius-xs)] px-2 py-0.5 text-[10px] font-semibold ${
                  item.status === "Low Threshold"
                    ? "bg-[var(--nbos-warning-tint)] text-[var(--nbos-warning)]"
                    : "bg-[var(--nbos-success-tint)] text-[var(--nbos-success)]"
                }`}
              >
                {item.status}
              </span>
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-[var(--nbos-ink-muted)]">
        Stock movement validations prevent negative inventory balances at persistence time.
      </p>
    </div>
  );
}

export function FinanceLedgerPreview() {
  const rows = [
    {
      id: "INV-0018",
      account: "Northstar Operations",
      total: "$12,400.00",
      balance: "$4,400.00 due",
      state: "Partial",
    },
    {
      id: "INV-0019",
      account: "Vanguard Systems",
      total: "$24,500.00",
      balance: "$0.00 due",
      state: "Paid",
    },
    {
      id: "EXP-0412",
      account: "Cloud Infrastructure Ledger",
      total: "$1,840.00",
      balance: "Verified",
      state: "Recorded",
    },
  ];

  return (
    <div className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-4 shadow-[var(--nbos-shadow-card)] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--nbos-divider)] pb-3">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="h-4 w-4 text-[var(--nbos-accent)]" aria-hidden="true" />
          <span className="text-xs font-bold text-[var(--nbos-ink-primary)]">
            Finance Invoicing &amp; Settlements
          </span>
        </div>
        <PreviewTag label="Server Calculated" />
      </div>

      <div className="mt-3.5 overflow-x-auto">
        <table className="w-full text-left text-[11.5px]">
          <thead>
            <tr className="border-b border-[var(--nbos-divider)] text-[10px] uppercase tracking-wider text-[var(--nbos-ink-muted)]">
              <th className="pb-2 font-semibold">Reference</th>
              <th className="pb-2 font-semibold">Counterparty</th>
              <th className="pb-2 text-right font-semibold">Amount</th>
              <th className="pb-2 text-right font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--nbos-divider)]">
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="nbos-mono py-2.5 font-semibold text-[var(--nbos-ink-primary)]">
                  {row.id}
                </td>
                <td className="py-2.5 text-[var(--nbos-ink-secondary)]">
                  <p className="font-medium text-[var(--nbos-ink-primary)]">{row.account}</p>
                  <p className="nbos-num text-[10px] text-[var(--nbos-ink-muted)]">{row.balance}</p>
                </td>
                <td className="nbos-num py-2.5 text-right font-bold text-[var(--nbos-ink-primary)]">
                  {row.total}
                </td>
                <td className="py-2.5 text-right">
                  <span
                    className={`inline-block rounded-[var(--nbos-radius-xs)] px-2 py-0.5 text-[10px] font-semibold ${
                      row.state === "Paid"
                        ? "bg-[var(--nbos-success-tint)] text-[var(--nbos-success)]"
                        : row.state === "Partial"
                          ? "bg-[var(--nbos-info-tint)] text-[var(--nbos-info)]"
                          : "bg-[var(--nbos-surface-2)] text-[var(--nbos-ink-secondary)]"
                    }`}
                  >
                    {row.state}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ProjectOverviewPreview() {
  const milestones = [
    { name: "ERP Customer & Data Mapping", pct: 100, status: "Completed" },
    { name: "Department Role Provisioning", pct: 75, status: "In Progress" },
    { name: "Billing Sign-off & Handover", pct: 25, status: "Scheduled" },
  ];

  return (
    <div className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-4 shadow-[var(--nbos-shadow-card)] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--nbos-divider)] pb-3">
        <div className="flex items-center gap-2">
          <FolderKanban className="h-4 w-4 text-[var(--nbos-accent)]" aria-hidden="true" />
          <span className="text-xs font-bold text-[var(--nbos-ink-primary)]">
            Client Implementation Rollout
          </span>
        </div>
        <PreviewTag label="Derived Progress" />
      </div>

      <div className="mt-3.5 space-y-3">
        {milestones.map((ms) => (
          <div
            key={ms.name}
            className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold text-[var(--nbos-ink-primary)]">
                {ms.name}
              </span>
              <span className="nbos-num text-[11px] font-bold text-[var(--nbos-accent)]">
                {ms.pct}%
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--nbos-surface-sunken)]">
              <div
                className="h-full rounded-full bg-[var(--nbos-accent)]"
                style={{ width: `${ms.pct}%` }}
              />
            </div>
            <p className="mt-1.5 text-[10px] font-medium text-[var(--nbos-ink-muted)]">
              Status: {ms.status} · Viewer/Contributor RBAC Enforced
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TaskBoardPreview() {
  const tasks = [
    {
      key: "TSK-081",
      title: "Verify ERP tax mapping before billing batch",
      priority: "High",
      assignee: "Finance Controller",
      status: "In Progress",
    },
    {
      key: "TSK-082",
      title: "Configure role visibility for Delivery Team",
      priority: "Medium",
      assignee: "Workspace Admin",
      status: "Blocked by TSK-081",
    },
    {
      key: "TSK-083",
      title: "Archive converted CRM discovery thread",
      priority: "Low",
      assignee: "Account Lead",
      status: "Done",
    },
  ];

  return (
    <div className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-4 shadow-[var(--nbos-shadow-card)] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--nbos-divider)] pb-3">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-[var(--nbos-accent)]" aria-hidden="true" />
          <span className="text-xs font-bold text-[var(--nbos-ink-primary)]">
            Shared Execution Queue
          </span>
        </div>
        <PreviewTag label="DAG Dependency Guard" />
      </div>

      <div className="mt-3.5 space-y-2">
        {tasks.map((task) => (
          <div
            key={task.key}
            className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] px-3 py-2.5 text-[11.5px]"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="nbos-mono text-[10px] font-semibold text-[var(--nbos-ink-muted)]">
                  {task.key}
                </span>
                <span className="rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-surface-2)] px-1.5 py-0.5 text-[9.5px] font-semibold text-[var(--nbos-ink-secondary)]">
                  {task.priority}
                </span>
              </div>
              <p className="mt-0.5 font-semibold text-[var(--nbos-ink-primary)]">{task.title}</p>
            </div>
            <div className="text-right text-[10px]">
              <p className="font-semibold text-[var(--nbos-ink-secondary)]">{task.assignee}</p>
              <p className="text-[var(--nbos-accent)]">{task.status}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AiAssistantPreview() {
  return (
    <div className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-bg)] p-4 text-[var(--nbos-shell-ink)] shadow-[var(--nbos-shadow-card)] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--nbos-shell-border)] pb-3">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-[var(--nbos-accent-muted)]" aria-hidden="true" />
          <span className="text-xs font-bold">NBOS Intelligence Assistant</span>
        </div>
        <span className="nbos-mono inline-flex items-center gap-1 rounded-[var(--nbos-radius-xs)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] px-2 py-0.5 text-[10px] text-[var(--nbos-shell-muted)]">
          <Lock className="h-2.5 w-2.5" aria-hidden="true" />
          <span>PERMISSION SCOPED</span>
        </span>
      </div>

      <div className="mt-3.5 space-y-3 text-[12px]">
        <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] p-3">
          <p className="nbos-label text-[9.5px] text-[var(--nbos-shell-muted)]">Prompt</p>
          <p className="mt-1 font-medium text-[var(--nbos-shell-ink)]">
            &ldquo;Which invoices are outstanding and who owns follow-up?&rdquo;
          </p>
        </div>

        <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-surface-1)] p-3.5 text-[var(--nbos-ink-primary)]">
          <p className="text-[12px] leading-relaxed text-[var(--nbos-ink-secondary)]">
            Illustrative output: Two invoices remain open in Finance receivables.{" "}
            <strong className="text-[var(--nbos-ink-primary)]">INV-0018</strong> holds a partial
            payment with follow-up assigned to the Account Lead.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <span className="nbos-mono rounded-[var(--nbos-radius-xs)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-tint-ice)] px-2 py-0.5 text-[10px] text-[var(--nbos-info)]">
              Citation: Finance Ledger [INV-0018]
            </span>
            <span className="nbos-mono rounded-[var(--nbos-radius-xs)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-tint-sage)] px-2 py-0.5 text-[10px] text-[var(--nbos-success)]">
              Citation: KB Collection [Billing-SOP]
            </span>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-[var(--nbos-divider)] pt-2.5">
            <span className="text-[11px] font-semibold text-[var(--nbos-ink-primary)]">
              Draft Action: Create Payment Reminder Task
            </span>
            <span className="nbos-mono rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-warning-tint)] px-2 py-0.5 text-[10px] font-bold text-[var(--nbos-warning)]">
              Awaiting ai.approve
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ModulePreviewBySlug({ slug }: { slug: ModuleSlug }) {
  switch (slug) {
    case "crm":
      return <CrmPipelinePreview />;
    case "erp-core":
      return <ErpCatalogPreview />;
    case "finance":
      return <FinanceLedgerPreview />;
    case "projects":
      return <ProjectOverviewPreview />;
    case "tasks":
      return <TaskBoardPreview />;
    case "ai-intelligence":
      return <AiAssistantPreview />;
  }
}

export function TrendMiniIndicator() {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--nbos-success)]">
      <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
      <span>Connected ledger</span>
    </span>
  );
}
