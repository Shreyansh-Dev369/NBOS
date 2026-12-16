import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck, Terminal } from "lucide-react";
import { ContactForm } from "@/components/marketing/contact-form";
import { MarketingHeroBand, MarketingPageShell } from "@/components/marketing/marketing-shell";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Contact & Deployment Inquiry",
  description:
    "Reach the NBOS team regarding workspace configuration, module dependencies, or dedicated infrastructure deployments.",
  path: "/contact",
});

export default function ContactPage() {
  return (
    <MarketingPageShell>
      <MarketingHeroBand
        eyebrow="Contact & Architecture Inquiry"
        title="Speak with NBOS about your workspace requirements."
        description="Submit questions on module activation, security architecture, or dedicated deployment options—backed by transparent server validation."
        breadcrumbs={[{ label: "Contact" }]}
      />

      <section className="py-12 sm:py-16">
        <div className="mx-auto grid max-w-[var(--nbos-container-marketing)] grid-cols-1 gap-10 px-5 sm:px-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <ContactForm />
          </div>

          <aside className="space-y-5 lg:col-span-5">
            <div className="rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-6">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--nbos-ink-primary)]">
                <Terminal className="h-4 w-4 text-[var(--nbos-accent)]" aria-hidden="true" />
                <span>Self-Service Quick Path</span>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                Want to explore the platform firsthand right away? Register an account, initialize an
                isolated multi-tenant workspace, and test module workflows immediately.
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <Link
                  href="/register"
                  className="inline-flex h-9 items-center rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-ink-primary)] px-4 text-xs font-bold text-[var(--nbos-surface-1)] hover:bg-[var(--nbos-accent)]"
                >
                  Create workspace
                </Link>
                <Link
                  href="/login"
                  className="inline-flex h-9 items-center rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] px-4 text-xs font-semibold text-[var(--nbos-ink-primary)]"
                >
                  Sign in
                </Link>
              </div>
            </div>

            <div className="rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-6">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--nbos-ink-primary)]">
                <ShieldCheck className="h-4 w-4 text-[var(--nbos-accent)]" aria-hidden="true" />
                <span>Production Delivery Configuration</span>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                In accordance with our strict accuracy architecture, this endpoint routes inquiries
                through <code className="nbos-mono">POST /api/contact</code> to{" "}
                <code className="nbos-mono">NBOS_CONTACT_WEBHOOK_URL</code> when configured. If
                unconfigured in your local environment, the interface reports status transparently
                without simulating transmission.
              </p>
            </div>
          </aside>
        </div>
      </section>
    </MarketingPageShell>
  );
}
