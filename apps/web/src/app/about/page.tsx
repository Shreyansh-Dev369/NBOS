import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { MarketingHeroBand, MarketingPageShell } from "@/components/marketing/marketing-shell";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "About NBOS",
  description:
    "The mission and architectural principles behind NBOS — Narayana Business Operating Systems.",
  path: "/about",
});

const PRINCIPLES = [
  {
    code: "01",
    title: "Your business. Your modules. Your operating system.",
    body: "Organizations should never be forced to buy monolithic enterprise suites or manually reconcile five disconnected spreadsheets. NBOS allows each workspace to activate only the operational domains it uses.",
  },
  {
    code: "02",
    title: "Canonical master data over fragile sync scripts.",
    body: "By grounding CRM, ERP Core, Finance, Projects, Tasks, and AI on shared relational models inside PostgreSQL, converting a customer or tracking a payment stays deterministic and audit-logged.",
  },
  {
    code: "03",
    title: "Fail-closed security & explicit human control.",
    body: "Role permissions validate on the backend per request, AI outputs require human review before database mutations, and roadmap capabilities are separated clearly from shipped Version 1 features.",
  },
] as const;

export default function AboutPage() {
  return (
    <MarketingPageShell>
      <MarketingHeroBand
        eyebrow="About NBOS"
        title="Building coherent software infrastructure for real business operations."
        description="NBOS — Narayana Business Operating Systems — is engineered around a direct thesis: businesses run cleaner when customers, operations, billing, project delivery, and permission-scoped intelligence share one foundational architecture."
        breadcrumbs={[{ label: "About" }]}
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
              Contact NBOS
            </Link>
          </>
        }
      />

      <section className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] py-14 sm:py-20">
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <div className="max-w-3xl">
            <p className="nbos-label text-[var(--nbos-accent)]">Product Philosophy</p>
            <h2 className="nbos-display-lg mt-3">
              Engineered as an operating system, not another isolated point tool.
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {PRINCIPLES.map((item) => (
              <div
                key={item.code}
                className="rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] p-6 sm:p-7"
              >
                <span className="nbos-mono inline-flex h-7 w-7 items-center justify-center rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] text-xs font-bold text-[var(--nbos-ink-primary)]">
                  {item.code}
                </span>
                <h3 className="mt-4 text-base font-extrabold text-[var(--nbos-ink-primary)]">
                  {item.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[var(--nbos-ink-secondary)]">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <div className="rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-6 sm:p-10">
            <p className="nbos-label text-[var(--nbos-accent)]">Communication Commitment</p>
            <h2 className="mt-2 text-2xl font-extrabold text-[var(--nbos-ink-primary)]">
              Transparent product truth over artificial marketing claims
            </h2>
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--nbos-ink-secondary)]">
              NBOS Version 1 delivers working multi-tenant organizations, RBAC governance, CRM,
              ERP Core, Finance invoicing, Projects, Tasks, Knowledge RAG, and human-approved AI
              workflows. Features outside current scope—including external email dispatch, third-party
              OAuth syncs, and finalized commercial seat schedules—are marked explicitly throughout
              this site rather than disguised behind synthetic numbers or fabricated testimonials.
            </p>
          </div>
        </div>
      </section>
    </MarketingPageShell>
  );
}
