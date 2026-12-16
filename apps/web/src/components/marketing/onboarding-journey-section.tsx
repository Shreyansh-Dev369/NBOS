"use client";

import { useState } from "react";
import { Blocks, Building2, LayoutDashboard, Plug, Users } from "lucide-react";

const ONBOARDING_STEPS = [
  {
    step: "01",
    title: "Create your workspace.",
    summary:
      "Register your account and initialize an isolated multi-tenant organization with your industry, timezone, and base reporting currency.",
    detail:
      "Each organization receives dedicated UUID scoping, system RBAC roles (Owner, Administrator, Manager, Employee), and an immutable audit trail from day one.",
    icon: Building2,
  },
  {
    step: "02",
    title: "Choose your business modules.",
    summary:
      "Enable CRM, ERP Core, Finance, Project Management, Task Management, and AI Intelligence—validated against prerequisite dependencies.",
    detail:
      "Need to simplify later? Disabling a module removes its routes from navigation cleanly without ever deleting stored tenant records.",
    icon: Blocks,
  },
  {
    step: "03",
    title: "Invite your team.",
    summary:
      "Generate organization-scoped invitations assigned to system roles or custom permission matrices tailored to your operational structure.",
    detail:
      "Restricted roles never see unauthorized routes or metrics—such as concealing Finance figures from contributors who lack finance.read.",
    icon: Users,
  },
  {
    step: "04",
    title: "Connect your tools.",
    summary:
      "Configure supported LLM & embedding adapters (Gemini or OpenAI) and inspect integration readiness across your tenant.",
    detail:
      "Every adapter reports honest live status (`configured` vs. `disconnected` / `unconfigured`) so teams never mistake scaffolded connectors for active syncs.",
    icon: Plug,
  },
  {
    step: "05",
    title: "Manage your business from one place.",
    summary:
      "Operate across sales pipelines, inventory, invoices, milestones, shared tasks, and grounded AI inside a single cohesive OS shell.",
    detail:
      "Every mutation flows through server-verified business logic and lands in one unified cross-module overview.",
    icon: LayoutDashboard,
  },
] as const;

export function OnboardingJourneySection() {
  const [activeIndex, setActiveIndex] = useState(0);
  const current = ONBOARDING_STEPS[activeIndex] ?? ONBOARDING_STEPS[0];

  return (
    <section
      id="how-it-works"
      className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl space-y-3">
          <p className="nbos-mono text-xs font-medium uppercase tracking-[0.08em] text-[var(--nbos-accent)]">
            HOW NBOS WORKS
          </p>
          <h2 className="text-3xl font-extrabold tracking-[-0.03em] text-[var(--nbos-ink-primary)] sm:text-4xl">
            From zero to a unified operating system in five deliberate steps.
          </h2>
        </div>

        <div className="mt-12 grid gap-8 lg:grid-cols-12 lg:items-start">
          {/* Interactive Step Rail */}
          <div className="divide-y divide-[var(--nbos-border-subtle)] overflow-hidden rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] lg:col-span-7">
            {ONBOARDING_STEPS.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`nbos-focusable flex w-full items-start gap-4 p-5 text-left transition-colors cursor-pointer ${
                    selected
                      ? "bg-[var(--nbos-tint-ice)]"
                      : "hover:bg-[var(--nbos-surface-2)]/60"
                  }`}
                >
                  <span
                    className={`nbos-mono inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-xs font-bold ${
                      selected
                        ? "bg-[var(--nbos-accent)] text-[var(--nbos-accent-contrast)]"
                        : "bg-[var(--nbos-surface-2)] text-[var(--nbos-ink-secondary)]"
                    }`}
                  >
                    {item.step}
                  </span>
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-[var(--nbos-ink-primary)] sm:text-base">
                      {item.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                      {item.summary}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Step Spotlight */}
          <div className="rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-bg)] p-7 text-[var(--nbos-shell-ink)] shadow-[var(--nbos-shadow-frame)] lg:col-span-5">
            <div className="flex items-center justify-between border-b border-[var(--nbos-shell-border)] pb-4">
              <span className="nbos-mono text-xs font-semibold text-[var(--nbos-accent-muted)]">
                STEP {current.step} OF 05
              </span>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] bg-[var(--nbos-shell-badge-bg)] text-[var(--nbos-shell-badge-ink)]">
                <current.icon className="h-4 w-4" />
              </span>
            </div>

            <h3 className="mt-6 text-2xl font-extrabold tracking-[-0.02em]">
              {current.title}
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[var(--nbos-shell-muted)]">
              {current.summary}
            </p>
            <div className="mt-5 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] p-4">
              <p className="nbos-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--nbos-accent-muted)]">
                PLATFORM GUARANTEE
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--nbos-shell-ink)]">
                {current.detail}
              </p>
            </div>

            {/* Step progress bar */}
            <div className="mt-6 flex items-center gap-1.5">
              {ONBOARDING_STEPS.map((s, idx) => (
                <span
                  key={s.step}
                  className={`h-1.5 flex-1 rounded-full transition-colors ${
                    idx <= activeIndex
                      ? "bg-[var(--nbos-accent-muted)]"
                      : "bg-[var(--nbos-shell-border)]"
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
