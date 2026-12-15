"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, Lock, Layers, Shield } from "lucide-react";
import { NbosMark } from "@/components/ui/nbos-mark";
import { Badge } from "@/components/ui/badge";

const SYSTEM_PILLARS = [
  {
    id: "isolation",
    label: "Tenant Isolation",
    heading: "Server-verified boundaries on every query.",
    summary:
      "Every organization operates inside its own isolated tenant boundary. Memberships, permissions, and enabled modules are resolved strictly on the server—never trusted from browser claims.",
    specs: [
      "PostgreSQL UUID tenant scoping across all business tables",
      "Per-organization roles, custom permission matrices, and audit trail",
      "Automated cross-tenant access rejection verified in CI",
    ],
  },
  {
    id: "modules",
    label: "Modular Core",
    heading: "Enable only the operational modules your business needs.",
    summary:
      "CRM, ERP Core, Finance, Project Management, Task Management, and AI Intelligence share one unified data layer while honoring explicit dependency and permission rules.",
    specs: [
      "Persistent per-organization module registry with prerequisite checks",
      "Disabling a module removes workspace routes without deleting stored records",
      "Shared task & entity foundation across sales, projects, and operations",
    ],
  },
  {
    id: "ai",
    label: "Governed AI",
    heading: "Provider-independent intelligence with honest state.",
    summary:
      "Connect Gemini or OpenAI through a strict adapter boundary. Knowledge sources carry tenant and RBAC metadata so the assistant never retrieves unauthorized records or fabricates answers.",
    specs: [
      "pgvector retrieval isolation scoped to organization and user permissions",
      "Explicit unconfigured status when credentials are absent—never fake outputs",
      "Controlled execution records and approval gates for sensitive actions",
    ],
  },
] as const;

export default function HomePage() {
  const [activePillar, setActivePillar] = useState<string>("isolation");
  const current =
    SYSTEM_PILLARS.find((p) => p.id === activePillar) ?? SYSTEM_PILLARS[0];

  return (
    <div className="min-h-screen bg-[var(--nbos-bg-canvas)] text-[var(--nbos-ink-primary)]">
      {/* Top Navigation */}
      <header className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <NbosMark size={24} />
            <div className="flex items-baseline gap-2">
              <span className="text-base font-semibold tracking-tight">NBOS</span>
              <span className="hidden text-xs text-[var(--nbos-ink-muted)] sm:inline">
                Narayana Business Operating Systems
              </span>
            </div>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="nbos-focusable rounded-[var(--nbos-radius-sm)] px-3 py-1.5 text-sm font-medium text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-surface-2)] hover:text-[var(--nbos-ink-primary)]"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="nbos-focusable inline-flex items-center gap-1.5 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-accent)] px-4 py-2 text-sm font-medium text-[var(--nbos-accent-contrast)] hover:bg-[var(--nbos-accent-hover)]"
            >
              Create workspace
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Architectural Hero */}
      <section className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-20">
          <div className="space-y-6 lg:col-span-7">
            <Badge tone="accent">NBOS Version 1.0 — Core Platform Foundation</Badge>
            <h1 className="text-3xl font-semibold leading-[1.12] tracking-[-0.03em] sm:text-5xl">
              One platform. Every business. Its own operating system.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-[var(--nbos-ink-secondary)]">
              Narayana Business Operating Systems unifies CRM, ERP Core,
              Finance, Projects, Tasks, and governed AI inside a strict
              multi-tenant architecture—engineered for operational clarity rather
              than disconnected SaaS sprawl.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/register"
                className="nbos-focusable inline-flex items-center gap-2 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-accent)] px-5 py-2.5 text-sm font-medium text-[var(--nbos-accent-contrast)] hover:bg-[var(--nbos-accent-hover)]"
              >
                Establish your organization
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="nbos-focusable inline-flex items-center rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-5 py-2.5 text-sm font-medium text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-surface-2)]"
              >
                Access existing workspace
              </Link>
            </div>
          </div>

          {/* Real System Architecture Matrix */}
          <div className="border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-2)] p-5 lg:col-span-5">
            <div className="mb-4 flex items-center justify-between border-b border-[var(--nbos-border-subtle)] pb-3">
              <span className="nbos-mono text-xs font-medium uppercase tracking-[0.06em] text-[var(--nbos-ink-secondary)]">
                SYSTEM TOPOLOGY
              </span>
              <span className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                MODULAR MONOLITH
              </span>
            </div>
            <div className="space-y-2.5 text-xs">
              {[
                {
                  layer: "01 / Identity & RBAC",
                  detail: "Argon2id · Rotating Sessions · Granular Roles",
                },
                {
                  layer: "02 / Tenant Boundary",
                  detail: "Server-resolved Membership · Audit Trail",
                },
                {
                  layer: "03 / Module Registry",
                  detail: "CRM · ERP Core · Finance · Projects · Tasks",
                },
                {
                  layer: "04 / AI Governance",
                  detail: "Provider Adapters · pgvector · Approval Gates",
                },
              ].map((row) => (
                <div
                  key={row.layer}
                  className="flex flex-col justify-between gap-1 border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-3.5 py-2.5 sm:flex-row sm:items-center"
                >
                  <span className="nbos-mono font-medium text-[var(--nbos-ink-primary)]">
                    {row.layer}
                  </span>
                  <span className="text-[var(--nbos-ink-muted)]">{row.detail}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Pillar Explorer */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="nbos-mono text-xs uppercase tracking-[0.06em] text-[var(--nbos-ink-muted)]">
              ENGINEERING GUARANTEES
            </p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight">
              Built for verifiable control
            </h2>
          </div>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Architecture pillars">
            {SYSTEM_PILLARS.map((pillar) => {
              const selected = pillar.id === current.id;
              return (
                <button
                  key={pillar.id}
                  role="tab"
                  aria-selected={selected}
                  type="button"
                  onClick={() => setActivePillar(pillar.id)}
                  className={`nbos-focusable rounded-[var(--nbos-radius-sm)] border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    selected
                      ? "border-[var(--nbos-accent)] bg-[var(--nbos-accent)] text-[var(--nbos-accent-contrast)]"
                      : "border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-surface-2)]"
                  }`}
                >
                  {pillar.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] lg:grid-cols-12">
          <div className="space-y-4 border-b border-[var(--nbos-border-subtle)] p-6 lg:col-span-6 lg:border-b-0 lg:border-r">
            <div className="inline-flex h-8 w-8 items-center justify-center border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-2)] text-[var(--nbos-accent)]">
              {current.id === "isolation" ? (
                <Lock className="h-4 w-4" />
              ) : current.id === "modules" ? (
                <Layers className="h-4 w-4" />
              ) : (
                <Shield className="h-4 w-4" />
              )}
            </div>
            <h3 className="text-xl font-semibold tracking-tight">
              {current.heading}
            </h3>
            <p className="text-sm leading-relaxed text-[var(--nbos-ink-secondary)]">
              {current.summary}
            </p>
          </div>
          <div className="divide-y divide-[var(--nbos-border-subtle)] lg:col-span-6">
            {current.specs.map((spec) => (
              <div key={spec} className="flex items-start gap-3 p-5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--nbos-success)]" />
                <p className="text-sm text-[var(--nbos-ink-primary)]">{spec}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-4 py-6 text-xs text-[var(--nbos-ink-muted)] sm:flex-row sm:items-center sm:px-6">
          <span>NBOS — Narayana Business Operating Systems</span>
          <span className="nbos-mono">Version 1.0 Foundation · Multi-Tenant Core</span>
        </div>
      </footer>
    </div>
  );
}
