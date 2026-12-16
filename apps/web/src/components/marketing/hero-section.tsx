import Link from "next/link";
import { ArrowRight, Layers, ShieldCheck, Sparkles } from "lucide-react";
import { HeroWorkspaceComposition } from "@/components/marketing/previews/product-previews";

export function HeroSection() {
  return (
    <section
      aria-labelledby="hero-heading"
      className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] pb-16 pt-12 sm:pb-24 sm:pt-16 lg:pb-28 lg:pt-20"
    >
      <div className="mx-auto grid max-w-[var(--nbos-container-marketing)] grid-cols-1 items-center gap-12 px-5 sm:px-8 lg:grid-cols-12 lg:gap-10">
        {/* Left editorial typography column */}
        <div className="lg:col-span-6">
          <p className="nbos-label inline-flex items-center gap-2 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-3 py-1 text-[11px] text-[var(--nbos-ink-secondary)] sm:rounded-[var(--nbos-radius-full)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--nbos-accent)]" />
            <span>Your business. Your modules. Your operating system.</span>
          </p>

          <h1 id="hero-heading" className="nbos-display-xl mt-6 max-w-2xl">
            Everything in your business.{" "}
            <span className="text-[var(--nbos-accent)]">Finally connected.</span>
          </h1>

          <p className="mt-6 max-w-xl text-base leading-relaxed text-[var(--nbos-ink-secondary)] sm:text-[18px]">
            NBOS brings your people, operations, customers, finances and intelligence into one
            configurable business operating system.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3.5">
            <Link
              href="/platform"
              className="inline-flex h-12 items-center gap-2 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-ink-primary)] px-6 text-sm font-bold text-[var(--nbos-surface-1)] transition-colors hover:bg-[var(--nbos-accent)] hover:text-[var(--nbos-accent-contrast)]"
            >
              <span>Explore NBOS</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>

            <Link
              href="#how-it-works"
              className="inline-flex h-12 items-center rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-6 text-sm font-semibold text-[var(--nbos-ink-primary)] transition-colors hover:bg-[var(--nbos-surface-2)]"
            >
              See how it works
            </Link>

            <Link
              href="/register"
              className="inline-flex h-12 items-center px-2 text-sm font-semibold text-[var(--nbos-accent)] underline-offset-4 hover:underline"
            >
              Create workspace →
            </Link>
          </div>

          {/* Grounded technical trust signals — architectural capabilities only */}
          <dl className="mt-10 grid grid-cols-1 gap-4 border-t border-[var(--nbos-divider)] pt-6 sm:grid-cols-3">
            <div>
              <dt className="flex items-center gap-1.5 text-xs font-bold text-[var(--nbos-ink-primary)]">
                <Layers className="h-3.5 w-3.5 text-[var(--nbos-accent)]" aria-hidden="true" />
                <span>6 Core Modules</span>
              </dt>
              <dd className="mt-1 text-xs leading-snug text-[var(--nbos-ink-muted)]">
                CRM, ERP Core, Finance, Projects, Tasks &amp; AI inside one schema.
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 text-xs font-bold text-[var(--nbos-ink-primary)]">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--nbos-accent)]" aria-hidden="true" />
                <span>Tenant Isolation</span>
              </dt>
              <dd className="mt-1 text-xs leading-snug text-[var(--nbos-ink-muted)]">
                UUID org scoping with 34 server-enforced RBAC permissions.
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 text-xs font-bold text-[var(--nbos-ink-primary)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--nbos-accent)]" aria-hidden="true" />
                <span>Governed AI</span>
              </dt>
              <dd className="mt-1 text-xs leading-snug text-[var(--nbos-ink-muted)]">
                PGVector citations with human approval prior to mutations.
              </dd>
            </div>
          </dl>
        </div>

        {/* Right asymmetric layered product preview composition */}
        <div className="lg:col-span-6">
          <HeroWorkspaceComposition />
        </div>
      </div>
    </section>
  );
}
