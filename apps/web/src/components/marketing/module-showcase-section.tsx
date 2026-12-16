"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, CheckCircle2 } from "lucide-react";
import { NBOS_MODULES, type ModuleSlug } from "@/data/marketing/modules-catalog";
import { ModulePreviewBySlug } from "@/components/marketing/previews/product-previews";

export function ModuleShowcaseSection() {
  const [activeSlug, setActiveSlug] = useState<ModuleSlug>("crm");
  const selected = NBOS_MODULES.find((m) => m.slug === activeSlug) ?? NBOS_MODULES[0];
  if (!selected) return null;

  return (
    <section
      id="modules"
      aria-labelledby="modules-showcase-heading"
      className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
          <div className="max-w-2xl">
            <p className="nbos-label text-[var(--nbos-accent)]">Core Modules Directory</p>
            <h2 id="modules-showcase-heading" className="nbos-display-lg mt-3">
              Six specialized workspaces. One unified architecture.
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-[var(--nbos-ink-secondary)]">
              Every NBOS module brings dedicated workflows—from pipeline boards to ledger exports—while
              referencing canonical customer, user, and task entities across the workspace.
            </p>
          </div>
          <Link
            href="/modules"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] px-4 py-2 text-xs font-bold text-[var(--nbos-ink-primary)] transition-colors hover:bg-[var(--nbos-surface-2)]"
          >
            <span>Explore full module directory</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {/* Accessible module selector tab strip */}
        <div
          role="tablist"
          aria-label="NBOS core modules showcase"
          className="mt-9 flex flex-wrap gap-2 border-b border-[var(--nbos-divider)] pb-4"
        >
          {NBOS_MODULES.map((mod) => {
            const isSelected = mod.slug === selected.slug;
            return (
              <button
                key={mod.slug}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveSlug(mod.slug)}
                className={`rounded-[var(--nbos-radius-sm)] px-4 py-2 text-xs font-bold transition-colors ${
                  isSelected
                    ? "bg-[var(--nbos-ink-primary)] text-[var(--nbos-surface-1)]"
                    : "border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] text-[var(--nbos-ink-secondary)] hover:border-[var(--nbos-border-strong)] hover:text-[var(--nbos-ink-primary)]"
                }`}
              >
                {mod.name}
              </button>
            );
          })}
        </div>

        {/* Dedicated bespoke preview + operational specification */}
        <div className="mt-8 grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-success-tint)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--nbos-success)]">
                {selected.availability}
              </span>
              <span className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                {selected.shortTagline}
              </span>
            </div>

            <h3 className="mt-4 text-2xl font-extrabold tracking-tight text-[var(--nbos-ink-primary)]">
              {selected.name}
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[var(--nbos-ink-secondary)]">
              {selected.purpose}
            </p>

            <dl className="mt-6 space-y-4 border-t border-[var(--nbos-divider)] pt-5 text-xs">
              <div>
                <dt className="nbos-label text-[10px] text-[var(--nbos-ink-muted)]">Who uses it</dt>
                <dd className="mt-1 font-medium text-[var(--nbos-ink-primary)]">
                  {selected.whoUsesIt}
                </dd>
              </div>
              <div>
                <dt className="nbos-label text-[10px] text-[var(--nbos-ink-muted)]">
                  Problem solved
                </dt>
                <dd className="mt-1 leading-relaxed text-[var(--nbos-ink-secondary)]">
                  {selected.problemSolved}
                </dd>
              </div>
              <div>
                <dt className="nbos-label text-[10px] text-[var(--nbos-ink-muted)]">
                  Connects with
                </dt>
                <dd className="mt-1.5 flex flex-wrap gap-1.5">
                  {selected.connections.map((conn) => (
                    <span
                      key={conn}
                      className="rounded-[var(--nbos-radius-xs)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] px-2 py-0.5 font-medium text-[var(--nbos-ink-primary)]"
                    >
                      {conn}
                    </span>
                  ))}
                </dd>
              </div>
            </dl>

            <ul className="mt-6 space-y-2 border-t border-[var(--nbos-divider)] pt-5">
              {selected.capabilities.slice(0, 3).map((cap) => (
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

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href={`/modules/${selected.slug}`}
                className="inline-flex h-10 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-ink-primary)] px-4 text-xs font-bold text-[var(--nbos-surface-1)] transition-colors hover:bg-[var(--nbos-accent)]"
              >
                <span>Explore {selected.name} details</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7">
            <ModulePreviewBySlug slug={selected.slug} />
          </div>
        </div>
      </div>
    </section>
  );
}
