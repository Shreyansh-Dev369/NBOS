"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { getModuleBySlug } from "@/data/marketing/modules-catalog";
import { SOLUTION_SCENARIOS } from "@/data/marketing/solutions-data";

export function SolutionsExplorer() {
  const [selectedId, setSelectedId] = useState(
    SOLUTION_SCENARIOS[0]?.id ?? "startups"
  );
  const current =
    SOLUTION_SCENARIOS.find((s) => s.id === selectedId) ?? SOLUTION_SCENARIOS[0];
  if (!current) return null;

  return (
    <div className="space-y-12">
      {/* Interactive preset selector */}
      <div className="rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-6 shadow-[var(--nbos-shadow-card)] sm:p-8">
        <p className="nbos-label text-[var(--nbos-accent)]">Interactive Workspace Preset</p>
        <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[var(--nbos-ink-primary)]">
          Inspect how NBOS adapts to organization size and operating model
        </h2>

        <div
          role="tablist"
          aria-label="Business solutions categories"
          className="mt-6 flex flex-wrap gap-2 border-b border-[var(--nbos-divider)] pb-4"
        >
          {SOLUTION_SCENARIOS.map((item) => {
            const active = item.id === current.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedId(item.id)}
                className={`rounded-[var(--nbos-radius-sm)] px-3.5 py-2 text-xs font-bold transition-colors ${
                  active
                    ? "bg-[var(--nbos-ink-primary)] text-[var(--nbos-surface-1)]"
                    : "border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] text-[var(--nbos-ink-secondary)] hover:border-[var(--nbos-border-strong)]"
                }`}
              >
                {item.audience}
              </button>
            );
          })}
        </div>

        <div className="mt-7 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <h3 className="text-xl font-extrabold text-[var(--nbos-ink-primary)]">
              {current.headline}
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[var(--nbos-ink-secondary)]">
              {current.summary}
            </p>

            <ul className="mt-5 space-y-2.5">
              {current.configurationHighlights.map((highlight) => (
                <li
                  key={highlight}
                  className="flex items-start gap-2.5 text-xs leading-relaxed text-[var(--nbos-ink-primary)]"
                >
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--nbos-accent)]"
                    aria-hidden="true"
                  />
                  <span>{highlight}</span>
                </li>
              ))}
            </ul>

            <div className="mt-6">
              <Link
                href="/register"
                className="inline-flex h-10 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-ink-primary)] px-4 text-xs font-bold text-[var(--nbos-surface-1)] hover:bg-[var(--nbos-accent)]"
              >
                <span>Start configuring {current.audience}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="space-y-4 rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-5 lg:col-span-6">
            <div>
              <p className="nbos-label text-[10px] text-[var(--nbos-success)]">
                Recommended Active Modules
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {current.recommendedModules.map((slug) => {
                  const mod = getModuleBySlug(slug);
                  return (
                    <Link
                      key={slug}
                      href={`/modules/${slug}`}
                      className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-accent)] bg-[var(--nbos-surface-1)] px-3 py-1.5 text-xs font-bold text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-selected-bg)]"
                    >
                      {mod?.name ?? slug}
                    </Link>
                  );
                })}
              </div>
            </div>

            {current.optionalAddOns.length > 0 && (
              <div className="border-t border-[var(--nbos-divider)] pt-4">
                <p className="nbos-label text-[10px] text-[var(--nbos-ink-muted)]">
                  Optional Later Additions
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {current.optionalAddOns.map((slug) => {
                    const mod = getModuleBySlug(slug);
                    return (
                      <Link
                        key={slug}
                        href={`/modules/${slug}`}
                        className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-3 py-1.5 text-xs font-medium text-[var(--nbos-ink-secondary)] hover:border-[var(--nbos-border-strong)]"
                      >
                        + {mod?.name ?? slug}
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Structured directory anchors for footer / mega-menu links */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {SOLUTION_SCENARIOS.map((item) => (
          <div
            key={item.id}
            id={item.id}
            className="flex flex-col justify-between rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-6"
          >
            <div>
              <p className="nbos-label text-[10px] text-[var(--nbos-accent)]">{item.audience}</p>
              <h3 className="mt-2 text-base font-extrabold text-[var(--nbos-ink-primary)]">
                {item.headline}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                {item.summary}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedId(item.id)}
              className="mt-5 self-start text-xs font-bold text-[var(--nbos-accent)] hover:underline"
            >
              Inspect module layout above ↑
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
