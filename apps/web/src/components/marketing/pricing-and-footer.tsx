import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { NbosWordmark } from "@/components/ui/nbos-mark";

interface PlanTier {
  name: string;
  positioning: string;
  priceLabel: string;
  cadenceNote: string;
  featured?: boolean;
  ctaLabel: string;
  ctaHref: string;
  features: string[];
}

const CONFIGURABLE_PLANS: PlanTier[] = [
  {
    name: "Workspace Foundation",
    positioning:
      "Core multi-tenant business operating system for teams establishing structured operations.",
    priceLabel: "Pricing TBD",
    cadenceNote: "Configurable plan · Contact for licensing schedule",
    ctaLabel: "Create workspace",
    ctaHref: "/register",
    features: [
      "Isolated multi-tenant organization workspace",
      "Shared Tasks & Project Management workflows",
      "Configurable system roles & team invitations",
      "Append-only security & activity audit trail",
    ],
  },
  {
    name: "Unified Operations Suite",
    positioning:
      "Full cross-module CRM, ERP Core, Finance, and Governed AI intelligence in one system.",
    priceLabel: "Custom / Planned",
    cadenceNote: "Entitlements finalized upon commercial launch",
    featured: true,
    ctaLabel: "Get started",
    ctaHref: "/register",
    features: [
      "Everything in Workspace Foundation",
      "CRM Pipeline, lead conversion & ERP Core ledger",
      "Multi-line invoicing, partial payments & CSV/PDF export",
      "RAG Knowledge Base, SSE AI Assistant & Approval Queue",
    ],
  },
  {
    name: "Enterprise & Dedicated",
    positioning:
      "Self-hosted or isolated cloud deployments with custom RBAC governance and quota controls.",
    priceLabel: "Contact Sales",
    cadenceNote: "Tailored deployment & infrastructure terms",
    ctaLabel: "Access workspace",
    ctaHref: "/login",
    features: [
      "Dedicated PostgreSQL + pgvector deployment options",
      "Custom tenant roles across 34 granular permissions",
      "Organization AI token caps & rate-limit policies",
      "Priority onboarding & connector roadmap alignment",
    ],
  },
];

export function PricingAndFooterSection() {
  return (
    <>
      {/* Configurable Pricing Section (No invented prices or fake entitlements) */}
      <section
        id="pricing"
        className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] py-16 sm:py-24"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl space-y-3">
            <p className="nbos-mono text-xs font-medium uppercase tracking-[0.08em] text-[var(--nbos-accent)]">
              PLANS & DEPLOYMENT
            </p>
            <h2 className="text-3xl font-extrabold tracking-[-0.03em] text-[var(--nbos-ink-primary)] sm:text-4xl">
              Transparent plan architecture, configured to your modules.
            </h2>
            <p className="text-base text-[var(--nbos-ink-secondary)]">
              Commercial pricing tiers are configurable and finalized per
              deployment. Start testing the workspace foundation today without
              hidden entitlements.
            </p>
          </div>

          <div className="mt-12 grid gap-6 lg:grid-cols-3">
            {CONFIGURABLE_PLANS.map((plan) => (
              <div
                key={plan.name}
                className={`flex flex-col justify-between rounded-[var(--nbos-radius-xl)] border p-7 ${
                  plan.featured
                    ? "border-[var(--nbos-shell-bg)] bg-[var(--nbos-shell-bg)] text-[var(--nbos-shell-ink)] shadow-[var(--nbos-shadow-frame)]"
                    : "border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] text-[var(--nbos-ink-primary)]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-extrabold tracking-[-0.02em]">
                      {plan.name}
                    </h3>
                    {plan.featured && (
                      <span className="rounded-full bg-[var(--nbos-accent)] px-2.5 py-0.5 text-[10px] font-bold text-white">
                        Full Suite
                      </span>
                    )}
                  </div>
                  <p
                    className={`mt-2 text-xs leading-relaxed ${
                      plan.featured
                        ? "text-[var(--nbos-shell-muted)]"
                        : "text-[var(--nbos-ink-secondary)]"
                    }`}
                  >
                    {plan.positioning}
                  </p>

                  <div
                    className={`mt-6 border-y py-4 ${
                      plan.featured
                        ? "border-[var(--nbos-shell-border)]"
                        : "border-[var(--nbos-border-subtle)]"
                    }`}
                  >
                    <p className="text-2xl font-extrabold tracking-[-0.02em]">
                      {plan.priceLabel}
                    </p>
                    <p
                      className={`mt-1 text-[11px] ${
                        plan.featured
                          ? "text-[var(--nbos-shell-muted)]"
                          : "text-[var(--nbos-ink-muted)]"
                      }`}
                    >
                      {plan.cadenceNote}
                    </p>
                  </div>

                  <ul className="mt-5 space-y-2.5 text-xs">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check
                          className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                            plan.featured
                              ? "text-[var(--nbos-accent-muted)]"
                              : "text-[var(--nbos-success)]"
                          }`}
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href={plan.ctaHref}
                  className={`nbos-focusable mt-8 inline-flex h-11 items-center justify-center gap-2 rounded-full text-sm font-semibold transition-colors ${
                    plan.featured
                      ? "bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-surface-2)]"
                      : "bg-[var(--nbos-ink-primary)] text-[var(--nbos-surface-1)] hover:opacity-90"
                  }`}
                >
                  <span>{plan.ctaLabel}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final Editorial CTA */}
      <section className="bg-[var(--nbos-bg-canvas)] py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-8 rounded-[var(--nbos-radius-xl)] bg-[var(--nbos-shell-bg)] px-7 py-10 text-[var(--nbos-shell-ink)] sm:px-12 lg:flex-row lg:items-center">
            <div className="max-w-xl space-y-3">
              <p className="nbos-mono text-xs uppercase tracking-[0.08em] text-[var(--nbos-accent-muted)]">
                ESTABLISH YOUR WORKSPACE
              </p>
              <h2 className="text-3xl font-extrabold tracking-[-0.03em] sm:text-4xl">
                Run your business from one intelligent workspace.
              </h2>
              <p className="text-sm leading-relaxed text-[var(--nbos-shell-muted)]">
                Create an isolated organization, choose your active modules, and
                start working across CRM, ERP Core, Finance, Projects, Tasks,
                and governed AI.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/register"
                className="nbos-focusable inline-flex h-12 items-center gap-2 rounded-full bg-[var(--nbos-accent)] px-6 text-sm font-semibold text-white transition-colors hover:bg-[var(--nbos-accent-hover)]"
              >
                Create workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="nbos-focusable inline-flex h-12 items-center rounded-full border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] px-6 text-sm font-semibold text-[var(--nbos-shell-ink)] transition-colors hover:border-[var(--nbos-shell-muted)]"
              >
                Sign in
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Structured Footer */}
      <footer className="border-t border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-4">
              <NbosWordmark size={26} showSubtitle />
              <p className="max-w-xs text-xs leading-relaxed text-[var(--nbos-ink-muted)]">
                Narayana Business Operating Systems. One platform. Every
                business. Its own operating system.
              </p>
            </div>

            <div className="space-y-2.5 text-xs lg:col-span-2">
              <p className="font-bold text-[var(--nbos-ink-primary)]">Product</p>
              <ul className="space-y-2 text-[var(--nbos-ink-secondary)]">
                <li>
                  <Link href="#product" className="hover:text-[var(--nbos-ink-primary)]">
                    Architecture
                  </Link>
                </li>
                <li>
                  <Link href="#modules" className="hover:text-[var(--nbos-ink-primary)]">
                    Modules
                  </Link>
                </li>
                <li>
                  <Link href="#how-it-works" className="hover:text-[var(--nbos-ink-primary)]">
                    Onboarding
                  </Link>
                </li>
                <li>
                  <Link href="#pricing" className="hover:text-[var(--nbos-ink-primary)]">
                    Plans
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5 text-xs lg:col-span-2">
              <p className="font-bold text-[var(--nbos-ink-primary)]">
                Resources
              </p>
              <ul className="space-y-2 text-[var(--nbos-ink-secondary)]">
                <li>
                  <Link href="#ai" className="hover:text-[var(--nbos-ink-primary)]">
                    AI Governance
                  </Link>
                </li>
                <li>
                  <Link href="#integrations" className="hover:text-[var(--nbos-ink-primary)]">
                    Integrations
                  </Link>
                </li>
                <li>
                  <Link href="/login" className="hover:text-[var(--nbos-ink-primary)]">
                    Sign in
                  </Link>
                </li>
                <li>
                  <Link href="/register" className="hover:text-[var(--nbos-ink-primary)]">
                    Create account
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5 text-xs lg:col-span-2">
              <p className="font-bold text-[var(--nbos-ink-primary)]">
                Governance & Legal
              </p>
              <ul className="space-y-2 text-[var(--nbos-ink-secondary)]">
                <li>
                  <Link href="#product" className="hover:text-[var(--nbos-ink-primary)]">
                    Tenant Isolation
                  </Link>
                </li>
                <li>
                  <Link href="#ai" className="hover:text-[var(--nbos-ink-primary)]">
                    AI Security Model
                  </Link>
                </li>
                <li>
                  <span className="text-[var(--nbos-ink-muted)]">
                    Terms & Privacy (Configurable)
                  </span>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5 text-xs lg:col-span-2">
              <p className="font-bold text-[var(--nbos-ink-primary)]">
                Contact
              </p>
              <p className="text-[var(--nbos-ink-secondary)]">
                Organization inquiries & deployment onboarding
              </p>
              <Link
                href="/register"
                className="inline-block font-semibold text-[var(--nbos-accent)] hover:underline"
              >
                Request Workspace Access →
              </Link>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-start justify-between gap-2 border-t border-[var(--nbos-border-subtle)] pt-6 text-xs text-[var(--nbos-ink-muted)] sm:flex-row sm:items-center">
            <span>NBOS — Narayana Business Operating Systems</span>
            <span className="nbos-mono">
              Multi-Tenant Modular Core · v1.0
            </span>
          </div>
        </div>
      </footer>
    </>
  );
}
