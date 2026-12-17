"use client";

import Link from "next/link";
import { AlertTriangle, ArrowUpRight, CheckCircle2, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PagePanel } from "@/components/ui/page-panel";
import type { DashboardAttentionItem } from "@/lib/types";

function severityBadge(severity: string): {
  tone: "danger" | "warning" | "info";
  label: string;
} {
  if (severity === "danger") return { tone: "danger", label: "Overdue" };
  if (severity === "warning") return { tone: "warning", label: "Attention" };
  return { tone: "info", label: "Upcoming" };
}

export function AttentionCenter({
  items,
}: {
  items: readonly DashboardAttentionItem[];
}) {
  return (
    <PagePanel
      title="Attention & Action Center"
      subtitle="Prioritized operational items derived from overdue deadlines, receivables, and follow-ups."
      action={
        <span className="nbos-mono text-[11px] font-semibold text-[var(--nbos-ink-muted)]">
          {items.length} {items.length === 1 ? "item" : "items"}
        </span>
      }
    >
      {items.length === 0 ? (
        <div className="flex items-center gap-3 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-success-border)] bg-[var(--nbos-success-tint)]/60 p-4 text-xs">
          <CheckCircle2
            className="h-4 w-4 shrink-0 text-[var(--nbos-success)]"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold text-[var(--nbos-ink-primary)]">
              No overdue or blocked items requiring immediate action
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--nbos-ink-secondary)]">
              Tasks, invoices, and project milestones in your accessible modules are currently clear.
            </p>
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-[var(--nbos-border-subtle)]">
          {items.map((item) => {
            const sev = severityBadge(item.severity);
            return (
              <li key={item.id}>
                <Link
                  href={item.href}
                  className="nbos-focusable group flex items-center justify-between gap-3 rounded-[var(--nbos-radius-xs)] py-3 transition-colors hover:bg-[var(--nbos-hover-bg)]/60 px-1.5 -mx-1.5"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    {item.severity === "danger" ? (
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--nbos-danger)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <Clock
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--nbos-warning)]"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[var(--nbos-ink-primary)] group-hover:text-[var(--nbos-accent)]">
                        {item.title}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-[var(--nbos-ink-muted)]">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="nbos-mono hidden text-[11px] font-semibold text-[var(--nbos-ink-secondary)] sm:inline">
                      {item.meta}
                    </span>
                    <Badge tone={sev.tone}>{sev.label}</Badge>
                    <ArrowUpRight
                      className="h-3.5 w-3.5 text-[var(--nbos-ink-muted)] group-hover:text-[var(--nbos-accent)]"
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </PagePanel>
  );
}
