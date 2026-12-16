import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2 } from "lucide-react";
import { MarketingHeroBand, MarketingPageShell } from "@/components/marketing/marketing-shell";
import { ModulePreviewBySlug } from "@/components/marketing/previews/product-previews";
import { getModuleBySlug, NBOS_MODULES } from "@/data/marketing/modules-catalog";
import { buildPageMetadata } from "@/lib/seo";

export function generateStaticParams() {
  return NBOS_MODULES.map((mod) => ({ slug: mod.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const mod = getModuleBySlug(slug);
  if (!mod) {
    return buildPageMetadata({
      title: "Module Not Found",
      description: "The requested NBOS module overview does not exist.",
      path: "/modules",
    });
  }
  return buildPageMetadata({
    title: `${mod.name} Module`,
    description: mod.purpose,
    path: `/modules/${mod.slug}`,
  });
}

export default async function ModuleDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const mod = getModuleBySlug(slug);
  if (!mod) {
    notFound();
  }

  const related = mod.relatedSlugs
    .map((relSlug) => getModuleBySlug(relSlug))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  return (
    <MarketingPageShell>
      <MarketingHeroBand
        eyebrow={`${mod.availability} · ${mod.shortTagline}`}
        title={mod.name}
        description={mod.purpose}
        breadcrumbs={[{ label: "Modules", href: "/modules" }, { label: mod.name }]}
        actions={
          <>
            <Link
              href="/register"
              className="inline-flex h-11 items-center gap-2 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-ink-primary)] px-5 text-sm font-bold text-[var(--nbos-surface-1)] hover:bg-[var(--nbos-accent)]"
            >
              <span>Enable in new workspace</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/modules"
              className="inline-flex h-11 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-5 text-sm font-semibold text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-surface-2)]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>All modules</span>
            </Link>
          </>
        }
      />

      <section className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] py-14 sm:py-20">
        <div className="mx-auto grid max-w-[var(--nbos-container-marketing)] grid-cols-1 items-start gap-10 px-5 sm:px-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <div>
              <h2 className="nbos-label text-[var(--nbos-accent)]">Operational Problem Solved</h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--nbos-ink-secondary)]">
                {mod.problemSolved}
              </p>
            </div>

            <div>
              <h2 className="nbos-label text-[var(--nbos-accent)]">Primary Roles &amp; Users</h2>
              <p className="mt-2 text-sm font-medium text-[var(--nbos-ink-primary)]">
                {mod.whoUsesIt}
              </p>
            </div>

            <div>
              <h2 className="nbos-label text-[var(--nbos-accent)]">Implemented Capabilities</h2>
              <ul className="mt-3 space-y-2.5">
                {mod.capabilities.map((cap) => (
                  <li
                    key={cap}
                    className="flex items-start gap-2.5 text-sm text-[var(--nbos-ink-secondary)]"
                  >
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--nbos-accent)]"
                      aria-hidden="true"
                    />
                    <span>{cap}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-4 text-xs">
              <p className="font-bold text-[var(--nbos-ink-primary)]">Activation Dependencies</p>
              <p className="mt-1 text-[var(--nbos-ink-secondary)]">
                Prerequisites: {mod.prerequisites.join(", ")} · Connects directly with{" "}
                {mod.connections.join(", ")}.
              </p>
            </div>
          </div>

          <div className="space-y-6 lg:col-span-7">
            <ModulePreviewBySlug slug={mod.slug} />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {mod.keyWorkflows.map((wf) => (
                <div
                  key={wf.title}
                  className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-5"
                >
                  <h3 className="text-sm font-bold text-[var(--nbos-ink-primary)]">{wf.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                    {wf.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Related Modules */}
      <section className="py-14">
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <h2 className="nbos-section-title">Connected Ecosystem Modules</h2>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {related.map((rel) => (
              <Link
                key={rel.slug}
                href={`/modules/${rel.slug}`}
                className="group rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-5 transition-colors hover:border-[var(--nbos-accent)]"
              >
                <p className="nbos-mono text-[10.5px] font-semibold text-[var(--nbos-accent)]">
                  {rel.shortTagline}
                </p>
                <h3 className="mt-1.5 text-base font-bold text-[var(--nbos-ink-primary)]">
                  {rel.name}
                </h3>
                <p className="mt-2 line-clamp-2 text-xs text-[var(--nbos-ink-secondary)]">
                  {rel.purpose}
                </p>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </MarketingPageShell>
  );
}
