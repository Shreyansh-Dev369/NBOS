import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";

const CORE_PILLARS = [
  {
    code: "01",
    title: "Canonical Records, Never Synced Duplicates",
    detail:
      "A single ERP Customer record serves CRM deals, Finance invoices, and Project workspaces without webhook glue or duplicated spreadsheets.",
  },
  {
    code: "02",
    title: "Configurable Modules per Organization",
    detail:
      "Enable Tasks and ERP Core on day one, activate CRM or Finance when needed, and preserve relational integrity via server dependency checks.",
  },
  {
    code: "03",
    title: "Object-Level Access & Audit Accountability",
    detail:
      "Every mutation checks organization membership, custom RBAC matrices, and logs immutable operational events in PostgreSQL.",
  },
];

export function ProductIntroSection() {
  return (
    <section
      aria-labelledby="intro-heading"
      className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-5">
            <p className="nbos-label text-[var(--nbos-accent)]">Why a Business Operating System</p>
            <h2 id="intro-heading" className="nbos-display-lg mt-3">
              One platform. Every business. Its own operating system.
            </h2>
            <p className="mt-5 text-[15px] leading-relaxed text-[var(--nbos-ink-secondary)]">
              Traditional software forces organizations to stitch together separate CRM tools,
              spreadsheets, task boards, and billing portals. NBOS replaces fragmented tools with
              one structured operational spine where modules share records natively.
            </p>
            <div className="mt-6">
              <Link
                href="/platform"
                className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--nbos-accent)] hover:underline"
              >
                <span>Examine the platform architecture</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="divide-y divide-[var(--nbos-divider)] rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)]">
              {CORE_PILLARS.map((pillar) => (
                <div key={pillar.code} className="flex items-start gap-4 p-6 sm:p-7">
                  <span className="nbos-mono mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] text-xs font-bold text-[var(--nbos-ink-primary)]">
                    {pillar.code}
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-[var(--nbos-ink-primary)]">
                      {pillar.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[var(--nbos-ink-secondary)]">
                      {pillar.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 px-1 text-xs font-medium text-[var(--nbos-ink-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-[var(--nbos-success)]" aria-hidden="true" />
                <span>Next.js 16 + FastAPI Architecture</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-[var(--nbos-success)]" aria-hidden="true" />
                <span>Relational PostgreSQL 16 + pgvector</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-[var(--nbos-success)]" aria-hidden="true" />
                <span>Explicit User-Triggered Transitions</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
