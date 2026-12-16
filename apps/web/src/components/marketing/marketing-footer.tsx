import Link from "next/link";
import { NbosWordmark } from "@/components/brand";
import { FOOTER_COLUMNS } from "@/data/marketing/site-config";

export function MarketingFooter() {
  return (
    <footer className="border-t border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] py-14 sm:py-16">
      <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <NbosWordmark size={24} showSubtitle subtitle="Narayana Business Operating Systems" />
            <p className="mt-4 max-w-xs text-[13px] leading-relaxed text-[var(--nbos-ink-secondary)]">
              Your business. Your modules. Your operating system. One modular, multi-tenant
              environment unifying CRM, ERP Core, Finance, Projects, Tasks, and governed AI.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2 text-[11px] font-medium text-[var(--nbos-ink-muted)]">
              <span className="rounded-[var(--nbos-radius-xs)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-2 py-0.5">
                Version 1 Architecture
              </span>
              <span className="rounded-[var(--nbos-radius-xs)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-2 py-0.5">
                Multi-Tenant &amp; RBAC
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-8 lg:grid-cols-5">
            {FOOTER_COLUMNS.map((column) => (
              <div key={column.heading}>
                <p className="nbos-label text-[var(--nbos-ink-primary)]">{column.heading}</p>
                <ul className="mt-3 space-y-2.5 text-[13px] text-[var(--nbos-ink-secondary)]">
                  {column.links.map((item) => (
                    <li key={item.href + item.label}>
                      <Link
                        href={item.href}
                        className="transition-colors hover:text-[var(--nbos-ink-primary)]"
                      >
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-12 flex flex-col justify-between gap-4 border-t border-[var(--nbos-divider)] pt-6 text-[12px] text-[var(--nbos-ink-muted)] sm:flex-row sm:items-center">
          <p>
            NBOS — Narayana Business Operating Systems. Formal legal terms and commercial pricing
            schedules are published prior to general commercial billing.
          </p>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/platform#security" className="hover:text-[var(--nbos-ink-primary)]">
              Security Overview
            </Link>
            <Link href="/about" className="hover:text-[var(--nbos-ink-primary)]">
              About NBOS
            </Link>
            <Link href="/contact" className="hover:text-[var(--nbos-ink-primary)]">
              Contact
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
