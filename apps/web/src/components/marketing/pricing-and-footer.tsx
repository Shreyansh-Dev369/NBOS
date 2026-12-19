"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, ArrowUpRight, Check, ChevronDown } from "lucide-react";
import { PRICING_PLANS } from "@/data/marketing/pricing-data";

const HOMEPAGE_FAQS = [
  {
    q: "What is NBOS?",
    a: "NBOS (Narayana Business Operating Systems) is a configurable multi-tenant business operating system uniting CRM, ERP Core, Finance, Project Management, Task Management, and a permission-scoped AI layer on shared relational records.",
  },
  {
    q: "How is NBOS different from a CRM or ERP?",
    a: "Point tools trap customer data inside disconnected silos requiring fragile third-party syncs. In NBOS, CRM leads convert directly into canonical ERP Customer entries used identically by Finance invoices and Project workspaces.",
  },
  {
    q: "Can I choose my own modules?",
    a: "Yes. Organizations enable or disable individual modules cleanly during workspace initialization or later in Workspace Modules, while FastAPI validates prerequisites (such as CRM relying on Tasks and ERP Core).",
  },
  {
    q: "Can I invite employees?",
    a: "Yes. Workspace owners and administrators can invite staff members into departments and assign built-in system roles or custom roles without giving blanket permissions.",
  },
  {
    q: "How does workspace access work?",
    a: "NBOS separates access via tenant membership, system/custom roles spanning 37 permission keys, and object-level project roles (Lead, Contributor, Viewer). Server routes fail closed if a permission check fails.",
  },
  {
    q: "Does NBOS support AI?",
    a: "Yes. Version 1 ships a permission-scoped SSE Assistant, PGVector SQL knowledge retrieval with source citations, tenant token quotas, and SHA-256 hash-bound action proposals awaiting explicit human approval.",
  },
  {
    q: "Can different businesses use the same platform?",
    a: "Yes. NBOS is natively multi-tenant: every organization operates with its own UUID tenant scope, module selection, reporting currency, timezone, custom role matrix, and isolated audit history.",
  },
  {
    q: "How can I get started?",
    a: "Register an account, create your organization workspace, pick your active business modules, and explore the dashboard immediately—or contact our team for architecture guidance.",
  },
] as const;

export function PricingFaqCtaSection() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <>
      {/* Section K — Pricing Preview */}
      <section
        id="pricing"
        aria-labelledby="pricing-heading"
        className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] py-16 sm:py-24"
      >
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="nbos-label text-[var(--nbos-accent)]">Transparent Commercial Model</p>
              <h2 id="pricing-heading" className="nbos-display-lg mt-3">
                Structured plans scaled to active modules and governance.
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-[var(--nbos-ink-secondary)]">
                Commercial fee schedules for general release are currently being finalized. Review
                plan architecture below with honest status indicators.
              </p>
            </div>
            <Link
              href="/pricing"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-4 py-2 text-xs font-bold text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-surface-2)]"
            >
              <span>Compare full capability matrix</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {PRICING_PLANS.map((plan) => (
              <div
                key={plan.code}
                className={`flex flex-col justify-between rounded-[var(--nbos-radius-xl)] border p-6 sm:p-7 ${
                  plan.featured
                    ? "border-[var(--nbos-ink-primary)] bg-[var(--nbos-surface-1)] shadow-[var(--nbos-shadow-frame)]"
                    : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-extrabold text-[var(--nbos-ink-primary)]">
                      {plan.name}
                    </h3>
                    {plan.featured && (
                      <span className="rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-accent-tint)] px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--nbos-accent)]">
                        Full Suite
                      </span>
                    )}
                  </div>
                  <p className="mt-2 min-h-[42px] text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                    {plan.positioning}
                  </p>

                  <div className="mt-5 border-t border-[var(--nbos-divider)] pt-5">
                    <p className="nbos-num text-2xl font-extrabold tracking-tight text-[var(--nbos-ink-primary)]">
                      {plan.priceLabel}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--nbos-ink-muted)]">
                      {plan.billingNote}
                    </p>
                  </div>

                  <p className="nbos-label mt-5 text-[10px] text-[var(--nbos-accent)]">
                    {plan.includedModulesSummary}
                  </p>

                  <ul className="mt-3 space-y-2.5 text-xs text-[var(--nbos-ink-secondary)]">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--nbos-accent)]"
                          aria-hidden="true"
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href={plan.ctaHref}
                  className={`mt-8 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-[var(--nbos-radius-sm)] text-xs font-bold transition-colors ${
                    plan.featured
                      ? "bg-[var(--nbos-ink-primary)] text-[var(--nbos-surface-1)] hover:bg-[var(--nbos-accent)]"
                      : "border border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-surface-2)]"
                  }`}
                >
                  <span>{plan.ctaLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section L — FAQ Accordion */}
      <section
        id="faq"
        aria-labelledby="faq-heading"
        className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] py-16 sm:py-24"
      >
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <p className="nbos-label text-[var(--nbos-accent)]">Frequently Asked Questions</p>
              <h2 id="faq-heading" className="nbos-display-lg mt-3">
                Direct answers about the operating system.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--nbos-ink-secondary)]">
                Every response reflects verified Version 1 behavior across the Next.js application
                and FastAPI backend.
              </p>
              <Link
                href="/contact"
                className="mt-5 inline-flex items-center gap-1 text-xs font-bold text-[var(--nbos-accent)] hover:underline"
              >
                <span>Need architecture clarification? Contact NBOS</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="divide-y divide-[var(--nbos-divider)] rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] lg:col-span-8">
              {HOMEPAGE_FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq((curr) => (curr === idx ? null : idx))}
                      aria-expanded={isOpen}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-[var(--nbos-surface-2)] sm:px-6"
                    >
                      <span className="text-sm font-bold text-[var(--nbos-ink-primary)]">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[var(--nbos-ink-muted)] transition-transform duration-150 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-5 text-sm leading-relaxed text-[var(--nbos-ink-secondary)] sm:px-6">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Section M — Final CTA */}
      <section
        aria-labelledby="final-cta-heading"
        className="bg-[var(--nbos-bg-canvas)] py-16 sm:py-24"
      >
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <div className="rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-shell-bg)] px-6 py-12 text-[var(--nbos-shell-ink)] shadow-[var(--nbos-shadow-frame)] sm:px-12 sm:py-16">
            <div className="max-w-3xl">
              <p className="nbos-label text-[var(--nbos-accent-muted)]">Start With Your Modules</p>
              <h2
                id="final-cta-heading"
                className="mt-3 text-3xl font-extrabold tracking-tight text-[var(--nbos-shell-ink)] sm:text-5xl"
              >
                Give your business one place to work.
              </h2>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-[var(--nbos-shell-muted)]">
                Initialize an isolated multi-tenant workspace, select only the business modules you
                need, invite your team, and govern execution cleanly.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <Link
                  href="/register"
                  className="inline-flex h-12 items-center gap-2 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-shell-badge-bg)] px-6 text-sm font-bold text-[var(--nbos-shell-badge-ink)] transition-colors hover:bg-[var(--nbos-surface-1)]"
                >
                  <span>Get started with NBOS</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/contact"
                  className="inline-flex h-12 items-center rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] px-6 text-sm font-semibold text-[var(--nbos-shell-ink)] transition-colors hover:border-[var(--nbos-shell-muted)]"
                >
                  Contact the team
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
