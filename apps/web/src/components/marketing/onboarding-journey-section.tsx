"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, Lock, Shield, Users } from "lucide-react";

const SETUP_STEPS = [
  {
    step: "01",
    title: "Create an organization.",
    detail:
      "Provision your multi-tenant workspace identity, slug, default reporting currency, and timezone. Isolated TenantScopedRepository boundaries initialize immediately.",
  },
  {
    step: "02",
    title: "Select required modules.",
    detail:
      "Choose only the modules your operations need right now—such as CRM, Finance, Projects, or ERP Core—while NBOS validates prerequisite module links automatically.",
  },
  {
    step: "03",
    title: "Invite employees.",
    detail:
      "Add colleagues into your workspace with email verification tokens and assign them to business departments inside your organization directory.",
  },
  {
    step: "04",
    title: "Configure roles.",
    detail:
      "Start from four built-in system roles (Owner, Admin, Manager, Employee) or craft custom roles spanning 37 server-enforced operational and financial permissions.",
  },
  {
    step: "05",
    title: "Set up workflows.",
    detail:
      "Define catalog SKUs, pipeline stages, invoice numbering, Knowledge collections, and object-level project contributor vs. viewer boundaries.",
  },
  {
    step: "06",
    title: "Start managing operations.",
    detail:
      "Operate across sales, inventory, invoicing, project milestones, and permission-scoped AI summaries from one coherent interface.",
  },
] as const;

type ConfigModuleKey = "tasks" | "erp_core" | "crm" | "finance" | "projects" | "ai_assistant";

const CONFIGURABLE_MODULES: readonly {
  key: ConfigModuleKey;
  label: string;
  requires: readonly ConfigModuleKey[];
}[] = [
  { key: "tasks", label: "Task Management", requires: [] },
  { key: "erp_core", label: "ERP Core", requires: [] },
  { key: "crm", label: "CRM Pipeline", requires: ["tasks", "erp_core"] },
  { key: "finance", label: "Finance Invoicing", requires: ["erp_core"] },
  { key: "projects", label: "Project Management", requires: ["tasks"] },
  { key: "ai_assistant", label: "AI Business Assistant", requires: [] },
];

export function OnboardingJourneySection() {
  const [activeStep, setActiveStep] = useState(0);
  const [enabledModules, setEnabledModules] = useState<ConfigModuleKey[]>([
    "tasks",
    "erp_core",
    "crm",
  ]);

  const toggleModule = (modKey: ConfigModuleKey) => {
    setEnabledModules((prev) => {
      const exists = prev.includes(modKey);
      if (exists) {
        // Also disable dependents when removing a prerequisite
        const dependents = CONFIGURABLE_MODULES.filter((m) =>
          m.requires.includes(modKey)
        ).map((m) => m.key);
        return prev.filter((k) => k !== modKey && !dependents.includes(k));
      }
      const target = CONFIGURABLE_MODULES.find((m) => m.key === modKey);
      const next = new Set(prev);
      next.add(modKey);
      target?.requires.forEach((req) => next.add(req));
      return Array.from(next);
    });
  };

  return (
    <>
      {/* Section F — Configurable Workspace */}
      <section
        id="how-it-works"
        aria-labelledby="configurable-heading"
        className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] py-16 sm:py-24"
      >
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <div className="max-w-3xl">
            <p className="nbos-label text-[var(--nbos-accent)]">Configurable Operating System</p>
            <h2 id="configurable-heading" className="nbos-display-lg mt-3">
              Adopt only the modules your business operates today.
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-[var(--nbos-ink-secondary)]">
              One platform adapts to different businesses. Turn modules on cleanly during onboarding
              or evolve your configuration later without migrating databases.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* 6-step sequence selector */}
            <div className="space-y-2 lg:col-span-6">
              {SETUP_STEPS.map((item, idx) => {
                const isSelected = idx === activeStep;
                return (
                  <button
                    key={item.step}
                    type="button"
                    onClick={() => setActiveStep(idx)}
                    className={`w-full rounded-[var(--nbos-radius-md)] border p-4 text-left transition-all ${
                      isSelected
                        ? "border-[var(--nbos-accent)] bg-[var(--nbos-surface-1)] shadow-[var(--nbos-shadow-card)]"
                        : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] hover:border-[var(--nbos-border-strong)] hover:bg-[var(--nbos-surface-1)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span
                          className={`nbos-mono text-xs font-bold ${
                            isSelected ? "text-[var(--nbos-accent)]" : "text-[var(--nbos-ink-muted)]"
                          }`}
                        >
                          {item.step}
                        </span>{" "}
                        <span className="text-sm font-bold text-[var(--nbos-ink-primary)]">
                          {item.title}
                        </span>
                      </div>
                      <span className="nbos-mono text-[10px] font-semibold uppercase text-[var(--nbos-ink-muted)]">
                        {isSelected ? `STEP ${item.step} OF 06` : "Select"}
                      </span>
                    </div>
                    {isSelected && (
                      <p className="mt-2.5 pl-7 text-[13px] leading-relaxed text-[var(--nbos-ink-secondary)]">
                        {item.detail}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Interactive Module Prerequisite Configurator Preview */}
            <div className="rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-6 shadow-[var(--nbos-shadow-card)] sm:p-7 lg:col-span-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--nbos-divider)] pb-4">
                <div>
                  <p className="nbos-label text-[10px] text-[var(--nbos-accent)]">
                    Interactive Module Configurator
                  </p>
                  <h3 className="mt-1 text-base font-bold text-[var(--nbos-ink-primary)]">
                    Test dependency-safe module selection
                  </h3>
                </div>
                <span className="nbos-mono rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-surface-2)] px-2.5 py-1 text-[11px] font-semibold text-[var(--nbos-ink-primary)]">
                  {enabledModules.length} / 6 Active
                </span>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {CONFIGURABLE_MODULES.map((mod) => {
                  const active = enabledModules.includes(mod.key);
                  return (
                    <button
                      key={mod.key}
                      type="button"
                      onClick={() => toggleModule(mod.key)}
                      aria-pressed={active}
                      className={`flex items-start justify-between gap-2 rounded-[var(--nbos-radius-md)] border p-3.5 text-left transition-colors ${
                        active
                          ? "border-[var(--nbos-accent)] bg-[var(--nbos-selected-bg)]"
                          : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] hover:border-[var(--nbos-border-strong)]"
                      }`}
                    >
                      <div>
                        <p className="text-xs font-bold text-[var(--nbos-ink-primary)]">
                          {mod.label}
                        </p>
                        <p className="mt-1 text-[10.5px] text-[var(--nbos-ink-muted)]">
                          {mod.requires.length > 0
                            ? `Requires: ${mod.requires.join(" + ")}`
                            : "Independent module"}
                        </p>
                      </div>
                      <span
                        className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[var(--nbos-radius-xs)] border ${
                          active
                            ? "border-[var(--nbos-accent)] bg-[var(--nbos-accent)] text-[var(--nbos-accent-contrast)]"
                            : "border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)]"
                        }`}
                      >
                        {active && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-5 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-4 text-xs text-[var(--nbos-ink-secondary)]">
                <p className="font-bold text-[var(--nbos-ink-primary)]">
                  Backend Dependency Validation Active
                </p>
                <p className="mt-1 leading-relaxed">
                  Toggling <strong>CRM</strong> or <strong>Finance</strong> automatically satisfies
                  prerequisite links in FastAPI so customer records and task assignments stay
                  referentially intact.
                </p>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-1">
                <Link
                  href="/solutions"
                  className="text-xs font-bold text-[var(--nbos-accent)] hover:underline"
                >
                  See recommended business presets →
                </Link>
                <Link
                  href="/register"
                  className="inline-flex h-9 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-ink-primary)] px-4 text-xs font-bold text-[var(--nbos-surface-1)] transition-colors hover:bg-[var(--nbos-accent)]"
                >
                  <span>Initialize workspace</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section H — Team & Collaboration */}
      <section
        aria-labelledby="collaboration-heading"
        className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] py-16 sm:py-20"
      >
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="nbos-label text-[var(--nbos-accent)]">Team &amp; Access Control</p>
              <h2 id="collaboration-heading" className="nbos-display-lg mt-3">
                Teams collaborate inside verified boundaries.
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-[var(--nbos-ink-secondary)]">
                Each employee works within the same organization ledger while seeing only the
                modules, financial scopes, and projects permitted by server-side RBAC policy.
              </p>
              <Link
                href="/platform#rbac"
                className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-[var(--nbos-accent)] hover:underline"
              >
                <span>Inspect the 37-permission matrix</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-7">
              <div className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-5">
                <Users className="h-5 w-5 text-[var(--nbos-accent)]" aria-hidden="true" />
                <h3 className="mt-3 text-sm font-bold text-[var(--nbos-ink-primary)]">
                  4 Built-in + Custom Roles
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                  Owner, Admin, Manager, and Employee defaults plus granular role builders across
                  CRM, ERP, Finance, Projects, and AI.
                </p>
              </div>
              <div className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-5">
                <Lock className="h-5 w-5 text-[var(--nbos-accent)]" aria-hidden="true" />
                <h3 className="mt-3 text-sm font-bold text-[var(--nbos-ink-primary)]">
                  Object-Level Projects
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                  Assign members as Project Lead, Contributor, or Viewer—filtering task actions and
                  visibility cleanly on every request.
                </p>
              </div>
              <div className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-5">
                <Shield className="h-5 w-5 text-[var(--nbos-accent)]" aria-hidden="true" />
                <h3 className="mt-3 text-sm font-bold text-[var(--nbos-ink-primary)]">
                  Immutable Audit Feed
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                  Role edits, permission denials, lead conversions, invoices, and approvals emit
                  attributed organization activity events.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
