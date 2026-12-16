import type { Metadata } from "next";
import Link from "next/link";
import { MarketingHeroBand, MarketingPageShell } from "@/components/marketing/marketing-shell";
import { SolutionsExplorer } from "@/components/marketing/solutions-explorer";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Solutions by Business Stage",
  description:
    "How startups, SMBs, service agencies, project teams, and enterprise organizations configure NBOS modules around actual workflows.",
  path: "/solutions",
});

export default function SolutionsPage() {
  return (
    <MarketingPageShell>
      <MarketingHeroBand
        eyebrow="Configurable Solutions"
        title="One platform configured for how your organization actually operates."
        description="Rather than locking startups and multi-department enterprises into identical workflows, NBOS enables selective module stacks paired with explicit permission boundaries."
        breadcrumbs={[{ label: "Solutions" }]}
        actions={
          <Link
            href="/contact"
            className="inline-flex h-11 items-center rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-5 text-sm font-semibold text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-surface-2)]"
          >
            Discuss custom deployment scope
          </Link>
        }
      />

      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <SolutionsExplorer />
        </div>
      </section>
    </MarketingPageShell>
  );
}
