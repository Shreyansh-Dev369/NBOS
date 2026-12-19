"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import {
  RESOURCE_CATEGORIES,
  RESOURCES_CATALOG,
  type ResourceCategory,
} from "@/data/marketing/resources-data";

export function ResourcesExplorer() {
  const [selectedCategory, setSelectedCategory] = useState<ResourceCategory | "All">("All");

  const visibleEntries =
    selectedCategory === "All"
      ? RESOURCES_CATALOG
      : RESOURCES_CATALOG.filter((entry) => entry.category === selectedCategory);

  return (
    <div className="space-y-12">
      {/* Category filter bar */}
      <div>
        <div
          role="tablist"
          aria-label="Filter NBOS resources by category"
          className="flex flex-wrap gap-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === "All"}
            onClick={() => setSelectedCategory("All")}
            className={`rounded-[var(--nbos-radius-sm)] px-3.5 py-2 text-xs font-bold transition-colors ${
              selectedCategory === "All"
                ? "bg-[var(--nbos-ink-primary)] text-[var(--nbos-surface-1)]"
                : "border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-secondary)] hover:border-[var(--nbos-border-strong)]"
            }`}
          >
            All ({RESOURCES_CATALOG.length})
          </button>
          {RESOURCE_CATEGORIES.map((category) => {
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(category)}
                className={`rounded-[var(--nbos-radius-sm)] px-3.5 py-2 text-xs font-bold transition-colors ${
                  active
                    ? "bg-[var(--nbos-ink-primary)] text-[var(--nbos-surface-1)]"
                    : "border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-secondary)] hover:border-[var(--nbos-border-strong)]"
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        <div className="mt-7 grid grid-cols-1 gap-5 md:grid-cols-2">
          {visibleEntries.map((entry) => (
            <article
              key={entry.id}
              className="flex flex-col justify-between rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-6 shadow-[var(--nbos-shadow-card)]"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="nbos-label text-[10px] text-[var(--nbos-accent)]">
                    {entry.category}
                  </span>
                  <span className="nbos-mono rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-surface-2)] px-2 py-0.5 text-[10px] font-semibold text-[var(--nbos-ink-muted)]">
                    {entry.statusNote}
                  </span>
                </div>
                <h2 className="mt-3 text-lg font-extrabold text-[var(--nbos-ink-primary)]">
                  {entry.title}
                </h2>
                <p className="mt-2.5 text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                  {entry.summary}
                </p>

                <ul className="mt-4 space-y-2 border-t border-[var(--nbos-divider)] pt-4">
                  {entry.highlights.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-xs text-[var(--nbos-ink-secondary)]"
                    >
                      <CheckCircle2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--nbos-accent)]"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 pt-2">
                <Link
                  href={entry.targetHref}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--nbos-accent)] hover:underline"
                >
                  <span>{entry.ctaLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>

      {/* Honest Scope Comparison Reference */}
      <div
        id="scope"
        className="rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-6 sm:p-8"
      >
        <p className="nbos-label text-[var(--nbos-accent)]">Release Boundary Reference</p>
        <h2 className="mt-2 text-xl font-extrabold text-[var(--nbos-ink-primary)]">
          Implemented in Version 1 vs. Planned in Phase 4
        </h2>
        <p className="mt-2 max-w-2xl text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
          Static product documentation curated without fabricated publication dates or speculative
          press releases. Inspect exact module availability below.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-5 text-xs">
            <p className="font-bold text-[var(--nbos-success)]">Active in Current Release (v1)</p>
            <ul className="mt-2.5 space-y-1.5 text-[var(--nbos-ink-secondary)]">
              <li>• Multi-tenant org creation, module gating, and 37-permission RBAC</li>
              <li>• CRM Pipeline, ERP Core inventory ledger, Finance invoices/CSV/PDF</li>
              <li>• Projects, cyclic-guarded Tasks, PGVector RAG, and Approval AI queue</li>
            </ul>
          </div>
          <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-5 text-xs">
            <p className="font-bold text-[var(--nbos-ink-primary)]">Planned Phase 4 Extensions</p>
            <ul className="mt-2.5 space-y-1.5 text-[var(--nbos-ink-secondary)]">
              <li>• Production SMTP email transport (tokens safe-logged during local setup)</li>
              <li>• External calendar sync, messaging channels, and pre-built SaaS OAuth bridges</li>
              <li>• Validated machine learning forecasting &amp; risk scoring pipelines</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
