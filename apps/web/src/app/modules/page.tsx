import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { MarketingHeroBand, MarketingPageShell } from "@/components/marketing/marketing-shell";
import { ModulePreviewBySlug } from "@/components/marketing/previews/product-previews";
import { NBOS_MODULES } from "@/data/marketing/modules-catalog";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Modules Directory",
  description:
    "Explore all 6 implemented NBOS v1 modules: CRM, ERP Core, Finance, Project Management, Task Management, and the AI Business Assistant.",
  path: "/modules",
});

export default function ModulesDirectoryPage() {
  return (
    <MarketingPageShell>
      <MarketingHeroBand
        eyebrow="Modular Architecture · v1"
        title="Six interconnected modules. Activate only what you run."
        description="Every NBOS module solves a specialized operational domain while reading and writing shared canonical customers, users, tasks, and permission rules."
        breadcrumbs={[{ label: "Modules" }]}
        actions={
          <>
            <Link
              href="/register"
              className="inline-flex h-11 items-center gap-2 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-ink-primary)] px-5 text-sm font-bold text-[var(--nbos-surface-1)] hover:bg-[var(--nbos-accent)]"
            >
              <span>Configure your workspace</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/solutions"
              className="inline-flex h-11 items-center rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-5 text-sm font-semibold text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-surface-2)]"
            >
              See business presets
            </Link>
          </>
        }
      />

      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] space-y-16 px-5 sm:px-8">
          {NBOS_MODULES.map((mod, index) => (
            <article
              key={mod.slug}
              id={mod.slug}
              className={`grid grid-cols-1 items-start gap-8 rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-6 shadow-[var(--nbos-shadow-card)] sm:p-9 lg:grid-cols-12 ${
                index % 2 === 1 ? "lg:flex-row-reverse" : ""
              }`}
            >
              <div className="lg:col-span-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="nbos-mono rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-success-tint)] px-2.5 py-0.5 text-[10.5px] font-bold text-[var(--nbos-success)]">
                    {mod.availability}
                  </span>
                  <span className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                    {mod.shortTagline}
                  </span>
                </div>

                <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-[var(--nbos-ink-primary)]">
                  {mod.name}
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[var(--nbos-ink-secondary)]">
                  {mod.purpose}
                </p>

                <dl className="mt-5 space-y-3 border-t border-[var(--nbos-divider)] pt-4 text-xs">
                  <div>
                    <dt className="nbos-label text-[10px] text-[var(--nbos-ink-muted)]">
                      Target Users
                    </dt>
                    <dd className="mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                      {mod.whoUsesIt}
                    </dd>
                  </div>
                  <div>
                    <dt className="nbos-label text-[10px] text-[var(--nbos-ink-muted)]">
                      Prerequisites
                    </dt>
                    <dd className="mt-0.5 text-[var(--nbos-ink-secondary)]">
                      {mod.prerequisites.join(", ")}
                    </dd>
                  </div>
                </dl>

                <ul className="mt-5 space-y-2 border-t border-[var(--nbos-divider)] pt-4">
                  {mod.capabilities.slice(0, 3).map((cap) => (
                    <li
                      key={cap}
                      className="flex items-start gap-2 text-xs text-[var(--nbos-ink-secondary)]"
                    >
                      <CheckCircle2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--nbos-accent)]"
                        aria-hidden="true"
                      />
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-6">
                  <Link
                    href={`/modules/${mod.slug}`}
                    className="inline-flex h-10 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-ink-primary)] px-4 text-xs font-bold text-[var(--nbos-surface-1)] hover:bg-[var(--nbos-accent)]"
                  >
                    <span>Explore {mod.name} specifications</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-7">
                <ModulePreviewBySlug slug={mod.slug} />
              </div>
            </article>
          ))}
        </div>
      </section>
    </MarketingPageShell>
  );
}
