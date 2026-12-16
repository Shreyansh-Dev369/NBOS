import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { MarketingHeroBand, MarketingPageShell } from "@/components/marketing/marketing-shell";
import { PRICING_FAQS, PRICING_MATRIX_ROWS, PRICING_PLANS } from "@/data/marketing/pricing-data";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Pricing & Plan Structure",
  description:
    "Review NBOS workspace tier structures, module coverage, AI governance quotas, and transparent commercial availability status.",
  path: "/pricing",
});

export default function PricingPage() {
  return (
    <MarketingPageShell>
      <MarketingHeroBand
        eyebrow="Configurable Commercial Plans"
        title="Transparent tier architecture. Commercial fee schedule in finalization."
        description="Explore which operational capabilities, module prerequisites, and security governance layers belong in each workspace tier—without fabricated promotional prices or artificial urgency."
        breadcrumbs={[{ label: "Pricing" }]}
        actions={
          <>
            <Link
              href="/register"
              className="inline-flex h-11 items-center gap-2 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-ink-primary)] px-5 text-sm font-bold text-[var(--nbos-surface-1)] hover:bg-[var(--nbos-accent)]"
            >
              <span>Create workspace</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/contact"
              className="inline-flex h-11 items-center rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-5 text-sm font-semibold text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-surface-2)]"
            >
              Inquire on deployment pricing
            </Link>
          </>
        }
      />

      {/* Plan Cards */}
      <section className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] py-14 sm:py-20">
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {PRICING_PLANS.map((plan) => (
              <div
                key={plan.code}
                className={`flex flex-col justify-between rounded-[var(--nbos-radius-xl)] border p-6 sm:p-7 ${
                  plan.featured
                    ? "border-[var(--nbos-ink-primary)] bg-[var(--nbos-surface-1)] shadow-[var(--nbos-shadow-frame)]"
                    : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-extrabold text-[var(--nbos-ink-primary)]">
                      {plan.name}
                    </h2>
                    {plan.featured && (
                      <span className="rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-accent-tint)] px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--nbos-accent)]">
                        Full Suite
                      </span>
                    )}
                  </div>
                  <p className="mt-2 min-h-[44px] text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                    {plan.positioning}
                  </p>

                  <div className="mt-5 border-t border-[var(--nbos-divider)] pt-5">
                    <p className="nbos-num text-2xl font-extrabold text-[var(--nbos-ink-primary)]">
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
                      : "border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-surface-2)]"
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

      {/* Capability Comparison Table */}
      <section className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] py-14 sm:py-20">
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <h2 className="nbos-section-title">Capability &amp; Governance Comparison</h2>
          <div className="mt-6 overflow-x-auto rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)]">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--nbos-divider)] bg-[var(--nbos-bg-canvas)] text-[10.5px] uppercase tracking-wider text-[var(--nbos-ink-muted)]">
                  <th className="px-5 py-3.5 font-bold">Platform Capability</th>
                  <th className="px-5 py-3.5 font-bold">Workspace Foundation</th>
                  <th className="px-5 py-3.5 font-bold">Unified Operations Suite</th>
                  <th className="px-5 py-3.5 font-bold">Enterprise &amp; Dedicated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nbos-divider)]">
                {PRICING_MATRIX_ROWS.map((row) => (
                  <tr key={row.capability}>
                    <td className="px-5 py-3.5 font-semibold text-[var(--nbos-ink-primary)]">
                      {row.capability}
                    </td>
                    <td className="px-5 py-3.5 text-[var(--nbos-ink-secondary)]">
                      {row.foundation}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-[var(--nbos-accent)]">
                      {row.unified}
                    </td>
                    <td className="px-5 py-3.5 text-[var(--nbos-ink-secondary)]">
                      {row.enterprise}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Pricing FAQs */}
      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <h2 className="nbos-section-title">Commercial &amp; Activation Questions</h2>
          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
            {PRICING_FAQS.map((item) => (
              <div
                key={item.q}
                className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-6"
              >
                <h3 className="text-sm font-bold text-[var(--nbos-ink-primary)]">{item.q}</h3>
                <p className="mt-2 text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                  {item.a}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </MarketingPageShell>
  );
}
