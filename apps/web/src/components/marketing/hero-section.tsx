"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowRight,
  Bot,
  Briefcase,
  CheckCircle2,
  FileSpreadsheet,
  FolderKanban,
  ShieldCheck,
} from "lucide-react";

type FocusLayer = "finance" | "crm" | "projects" | "tasks" | "ai";

const MARGIN_INDEX: { id: FocusLayer; label: string }[] = [
  { id: "finance", label: "FINANCE LEDGER" },
  { id: "crm", label: "CRM PIPELINE" },
  { id: "projects", label: "PROJECTS" },
  { id: "tasks", label: "SHARED TASKS" },
  { id: "ai", label: "GOVERNED AI" },
];

export function HeroSection() {
  const [focused, setFocused] = useState<FocusLayer>("finance");

  return (
    <section className="relative overflow-hidden border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:gap-8 lg:px-8 lg:py-20">
        {/* Left Editorial Column */}
        <div className="space-y-7 lg:col-span-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] px-3.5 py-1.5 text-xs font-semibold text-[var(--nbos-ink-secondary)]">
            <span className="h-2 w-2 rounded-full bg-[var(--nbos-accent)]" />
            <span>Narayana Business Operating Systems</span>
          </div>

          <h1 className="text-[40px] font-extrabold leading-[1.03] tracking-[-0.04em] text-[var(--nbos-ink-primary)] sm:text-[54px] lg:text-[60px]">
            Your entire business, operating as one.
          </h1>

          <p className="max-w-lg text-base leading-[1.6] text-[var(--nbos-ink-secondary)] sm:text-[17px]">
            NBOS unifies CRM, ERP Core, Finance, Project Management, Shared
            Tasks, and governed AI inside a strict multi-tenant workspace—built
            for clarity and operational control.
          </p>

          {/* Primary & Secondary CTAs */}
          <div className="flex flex-wrap items-center gap-3.5 pt-1">
            <Link
              href="/register"
              className="nbos-focusable group inline-flex items-center gap-3 rounded-full bg-[var(--nbos-ink-primary)] py-2 pl-6 pr-2 text-sm font-semibold text-[var(--nbos-surface-1)] transition-opacity hover:opacity-92"
            >
              <span>Create workspace</span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--nbos-accent)] text-[var(--nbos-accent-contrast)] transition-transform duration-150 group-hover:translate-x-0.5">
                <ArrowRight className="h-4 w-4" />
              </span>
            </Link>

            <Link
              href="#modules"
              className="nbos-focusable inline-flex h-12 items-center rounded-full border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-5 text-sm font-semibold text-[var(--nbos-ink-primary)] transition-colors hover:bg-[var(--nbos-surface-2)]"
            >
              Explore modules
            </Link>
          </div>

          {/* Crisp editorial hairline accent */}
          <div className="hidden items-center gap-3 pt-1 sm:flex" aria-hidden="true">
            <svg width="96" height="16" viewBox="0 0 96 16" fill="none">
              <path
                d="M2 10C16 2 30 14 46 6C58 0 72 10 92 7"
                stroke="var(--nbos-accent)"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
              <circle cx="92" cy="7" r="2.5" fill="var(--nbos-ink-primary)" />
            </svg>
            <span className="text-xs font-medium text-[var(--nbos-ink-muted)]">
              Modular architecture · Server-verified permissions
            </span>
          </div>

          {/* Factual Architecture Capability Indicators */}
          <div className="grid grid-cols-3 gap-6 border-t border-[var(--nbos-border-subtle)] pt-6">
            <div>
              <p className="nbos-num text-2xl font-extrabold tracking-[-0.03em] text-[var(--nbos-ink-primary)] sm:text-3xl">
                6
              </p>
              <p className="mt-0.5 text-xs font-medium text-[var(--nbos-ink-muted)]">
                Integrated Modules
              </p>
            </div>
            <div>
              <p className="nbos-num text-2xl font-extrabold tracking-[-0.03em] text-[var(--nbos-ink-primary)] sm:text-3xl">
                34
              </p>
              <p className="mt-0.5 text-xs font-medium text-[var(--nbos-ink-muted)]">
                RBAC Permissions
              </p>
            </div>
            <div>
              <p className="nbos-num text-2xl font-extrabold tracking-[-0.03em] text-[var(--nbos-ink-primary)] sm:text-3xl">
                100%
              </p>
              <p className="mt-0.5 text-xs font-medium text-[var(--nbos-ink-muted)]">
                Tenant-Isolated
              </p>
            </div>
          </div>
        </div>

        {/* Right Layered Product Composition (Ref 1 Asymmetric Depth + Real NBOS Previews) */}
        <div className="relative lg:col-span-7 lg:pb-8">
          <div className="relative mx-auto max-w-[660px] pb-4 sm:pb-8">
            {/* Vertical Margin Selector (Ref 1 Architectural Anchor) */}
            <div className="mb-3 flex flex-wrap gap-2 lg:absolute lg:-right-2 lg:top-6 lg:z-30 lg:mb-0 lg:flex-col lg:items-end lg:gap-1.5">
              {MARGIN_INDEX.map((item) => {
                const active = focused === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFocused(item.id)}
                    onMouseEnter={() => setFocused(item.id)}
                    className={`nbos-mono inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[10px] font-medium tracking-[0.06em] transition-colors cursor-pointer ${
                      active
                        ? "bg-[var(--nbos-ink-primary)] text-[var(--nbos-surface-1)]"
                        : "bg-[var(--nbos-surface-2)] text-[var(--nbos-ink-muted)] hover:text-[var(--nbos-ink-primary)]"
                    }`}
                  >
                    <span>{item.label}</span>
                    {active && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--nbos-accent-muted)]" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Primary Layered Workspace Window */}
            <div
              className={`relative z-10 rounded-[20px] border-[1.5px] bg-[var(--nbos-surface-1)] p-4 transition-all duration-200 sm:mr-20 sm:p-5 ${
                focused === "finance"
                  ? "border-[var(--nbos-ink-primary)] shadow-[0_14px_34px_-14px_rgba(17,19,24,0.2)]"
                  : "border-[var(--nbos-border-strong)] shadow-[var(--nbos-shadow-card)]"
              }`}
            >
              {/* Window Top Chrome */}
              <div className="mb-4 flex items-center justify-between border-b border-[var(--nbos-border-subtle)] pb-3">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-[7px] bg-[var(--nbos-shell-bg)] text-[var(--nbos-shell-badge-bg)]">
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-[var(--nbos-ink-primary)]">
                      NBOS Workspace · Overview & Finance
                    </p>
                    <p className="nbos-mono text-[10px] text-[var(--nbos-ink-muted)]">
                      Illustrative workspace interface
                    </p>
                  </div>
                </div>
                <span className="nbos-mono rounded-full bg-[var(--nbos-tint-ice)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--nbos-accent)]">
                  RBAC: org.read
                </span>
              </div>

              {/* Soft Blue-Grey Financial Summary Area */}
              <div className="rounded-[12px] border border-[var(--nbos-tint-ice-border)] bg-[var(--nbos-tint-ice)] p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                      Cash Received vs. Invoiced
                    </p>
                    <p className="mt-1 text-lg font-extrabold tracking-[-0.02em] text-[var(--nbos-ink-primary)]">
                      Ledger-Verified Summary
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--nbos-shell-bg)] px-2.5 py-1 text-[10px] font-semibold text-[var(--nbos-shell-ink)]">
                    <span>Invoices · Payments · Expenses</span>
                  </div>
                </div>

                {/* Clean Vector Sparkline */}
                <svg
                  viewBox="0 0 420 96"
                  className="mt-3 w-full"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="hero-chart-grad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--nbos-accent)" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="var(--nbos-accent)" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M8 78 L68 62 L128 66 L188 46 L248 52 L308 28 L368 34 L412 16 L412 90 L8 90 Z"
                    fill="url(#hero-chart-grad)"
                  />
                  <path
                    d="M8 78 L68 62 L128 66 L188 46 L248 52 L308 28 L368 34 L412 16"
                    fill="none"
                    stroke="var(--nbos-accent)"
                    strokeWidth="2.25"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle
                    cx="308"
                    cy="28"
                    r="4.5"
                    fill="var(--nbos-surface-1)"
                    stroke="var(--nbos-accent)"
                    strokeWidth="2.5"
                  />
                </svg>

                <div className="mt-2 grid grid-cols-3 gap-2 border-t border-[var(--nbos-tint-ice-border)] pt-2.5 text-xs">
                  <div>
                    <span className="block text-[10px] text-[var(--nbos-ink-muted)]">
                      Invoiced Items
                    </span>
                    <span className="nbos-mono font-semibold text-[var(--nbos-ink-primary)]">
                      Server-Computed
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[var(--nbos-ink-muted)]">
                      Partial Payments
                    </span>
                    <span className="nbos-mono font-semibold text-[var(--nbos-success)]">
                      Overpay Guarded
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[var(--nbos-ink-muted)]">
                      Exports
                    </span>
                    <span className="nbos-mono font-semibold text-[var(--nbos-ink-primary)]">
                      CSV & PDF
                    </span>
                  </div>
                </div>
              </div>

              {/* Connected Module Strip inside Primary Window */}
              <div className="mt-3 grid grid-cols-3 gap-2.5">
                <div
                  className={`rounded-[10px] border p-3 transition-colors ${
                    focused === "projects"
                      ? "border-[var(--nbos-accent)] bg-[var(--nbos-accent-tint)]"
                      : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]"
                  }`}
                >
                  <div className="flex items-center justify-between text-[var(--nbos-ink-secondary)]">
                    <span className="text-[11px] font-semibold">Projects</span>
                    <FolderKanban className="h-3.5 w-3.5" />
                  </div>
                  <p className="mt-1.5 text-xs font-bold text-[var(--nbos-ink-primary)]">
                    Milestones & Tasks
                  </p>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--nbos-surface-2)]">
                    <div className="h-full w-3/4 rounded-full bg-[var(--nbos-accent)]" />
                  </div>
                </div>

                <div
                  className={`rounded-[10px] border p-3 transition-colors ${
                    focused === "tasks"
                      ? "border-[var(--nbos-accent)] bg-[var(--nbos-accent-tint)]"
                      : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-tint-sage)]"
                  }`}
                >
                  <div className="flex items-center justify-between text-[var(--nbos-ink-secondary)]">
                    <span className="text-[11px] font-semibold">Shared Tasks</span>
                    <CheckCircle2 className="h-3.5 w-3.5 text-[var(--nbos-success)]" />
                  </div>
                  <p className="mt-1.5 text-xs font-bold text-[var(--nbos-ink-primary)]">
                    List & Kanban
                  </p>
                  <p className="nbos-mono mt-1 text-[10px] text-[var(--nbos-ink-muted)]">
                    Dependencies + SLA
                  </p>
                </div>

                <div
                  className={`rounded-[10px] border p-3 transition-colors ${
                    focused === "ai"
                      ? "border-[var(--nbos-accent)] bg-[var(--nbos-accent-tint)]"
                      : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-tint-sand)]"
                  }`}
                >
                  <div className="flex items-center justify-between text-[var(--nbos-ink-secondary)]">
                    <span className="text-[11px] font-semibold">ERP Core</span>
                    <ShieldCheck className="h-3.5 w-3.5" />
                  </div>
                  <p className="mt-1.5 text-xs font-bold text-[var(--nbos-ink-primary)]">
                    SKU & Customers
                  </p>
                  <p className="nbos-mono mt-1 text-[10px] text-[var(--nbos-ink-muted)]">
                    Atomic Stock Ledger
                  </p>
                </div>
              </div>
            </div>

            {/* Overlapping Bottom-Left Preview Card: CRM Pipeline */}
            <div
              className={`relative z-20 mt-4 rounded-[16px] border-[1.5px] bg-[var(--nbos-surface-1)] p-4 transition-all duration-200 sm:-mt-5 sm:ml-2 sm:w-[56%] ${
                focused === "crm"
                  ? "border-[var(--nbos-accent)] shadow-[0_14px_30px_-10px_rgba(29,78,216,0.22)]"
                  : "border-[var(--nbos-ink-primary)] shadow-[var(--nbos-shadow-frame)]"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Briefcase className="h-4 w-4 text-[var(--nbos-accent)]" />
                  <span className="text-xs font-bold text-[var(--nbos-ink-primary)]">
                    CRM Pipeline & Lead Conversion
                  </span>
                </div>
                <span className="nbos-mono text-[10px] text-[var(--nbos-success)]">
                  → ERP Customer
                </span>
              </div>
              <div className="mt-3 grid grid-cols-4 gap-1.5 text-[10px]">
                {["Qualified", "Discovery", "Proposal", "Closed Won"].map(
                  (stage, i) => (
                    <div
                      key={stage}
                      className={`rounded-[6px] border px-2 py-1.5 ${
                        i === 3
                          ? "border-[var(--nbos-tint-sage-border)] bg-[var(--nbos-tint-sage)] font-semibold text-[var(--nbos-success)]"
                          : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] text-[var(--nbos-ink-secondary)]"
                      }`}
                    >
                      {stage}
                    </div>
                  )
                )}
              </div>
            </div>

            {/* Overlapping Dark Preview Card: Governed AI */}
            <div
              className={`relative z-20 mt-3 rounded-[16px] border bg-[var(--nbos-shell-bg)] p-4 text-[var(--nbos-shell-ink)] transition-all duration-200 sm:absolute sm:bottom-0 sm:right-0 sm:mt-0 sm:w-[40%] ${
                focused === "ai"
                  ? "border-[var(--nbos-accent-muted)] shadow-[0_18px_36px_-10px_rgba(17,19,24,0.45)]"
                  : "border-[var(--nbos-shell-border)] shadow-[var(--nbos-shadow-frame)]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                  <Bot className="h-3.5 w-3.5 text-[var(--nbos-accent-muted)]" />
                  NBOS AI Layer
                </span>
                <span className="nbos-mono rounded bg-[var(--nbos-shell-elevated)] px-1.5 py-0.5 text-[9px] text-[var(--nbos-accent-muted)]">
                  APPROVAL GATE
                </span>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-[var(--nbos-shell-muted)]">
                Queries authorized database tables & pgvector knowledge chunks;
                stages write proposals for explicit human review.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
