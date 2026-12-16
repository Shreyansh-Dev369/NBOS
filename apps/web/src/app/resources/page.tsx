import type { Metadata } from "next";
import Link from "next/link";
import { MarketingHeroBand, MarketingPageShell } from "@/components/marketing/marketing-shell";
import { ResourcesExplorer } from "@/components/marketing/resources-explorer";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Resources & Architecture Notes",
  description:
    "Curated NBOS product guides, multi-tenant operations playbooks, security architecture notes, and release boundary references.",
  path: "/resources",
});

export default function ResourcesPage() {
  return (
    <MarketingPageShell>
      <MarketingHeroBand
        eyebrow="Documentation & Guides"
        title="Product architecture notes, playbooks, and factual scope."
        description="Structured documentation curated directly alongside NBOS engineering deliverables—so operations leads and architects inspect real capabilities cleanly."
        breadcrumbs={[{ label: "Resources" }]}
        actions={
          <Link
            href="/platform"
            className="inline-flex h-11 items-center rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-5 text-sm font-semibold text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-surface-2)]"
          >
            Inspect platform overview
          </Link>
        }
      />

      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <ResourcesExplorer />
        </div>
      </section>
    </MarketingPageShell>
  );
}
