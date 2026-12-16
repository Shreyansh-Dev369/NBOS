import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { MarketingFooter } from "@/components/marketing/marketing-footer";

export function MarketingPageShell({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--nbos-bg-canvas)] text-[var(--nbos-ink-primary)]">
      <MarketingHeader />
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <MarketingFooter />
    </div>
  );
}

export function MarketingHeroBand({
  eyebrow,
  title,
  description,
  breadcrumbs,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  breadcrumbs?: readonly { label: string; href?: string }[];
  actions?: ReactNode;
}) {
  return (
    <section className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] py-14 sm:py-20">
      <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--nbos-ink-muted)]">
            <Link href="/" className="hover:text-[var(--nbos-ink-primary)]">
              Home
            </Link>
            {breadcrumbs.map((crumb) => (
              <span key={crumb.label} className="inline-flex items-center gap-1.5">
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                {crumb.href ? (
                  <Link href={crumb.href} className="hover:text-[var(--nbos-ink-primary)]">
                    {crumb.label}
                  </Link>
                ) : (
                  <span className="font-semibold text-[var(--nbos-ink-primary)]">{crumb.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}

        <p className="nbos-label text-[var(--nbos-accent)]">{eyebrow}</p>
        <h1 className="nbos-display-lg mt-3 max-w-4xl">{title}</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-[var(--nbos-ink-secondary)] sm:text-[17px]">
          {description}
        </p>
        {actions && <div className="mt-7 flex flex-wrap items-center gap-3">{actions}</div>}
      </div>
    </section>
  );
}
