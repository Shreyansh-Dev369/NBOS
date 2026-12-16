import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";

export interface TimelineEntry {
  id: string;
  title: string;
  description?: string;
  actor?: string;
  timestamp: string;
  badge?: string;
  tone?: "neutral" | "accent" | "success" | "warning" | "danger" | "info";
  icon?: ReactNode;
}

export function Timeline({
  entries,
  emptyLabel = "No recorded timeline events.",
}: {
  entries: readonly TimelineEntry[];
  emptyLabel?: string;
}) {
  if (entries.length === 0) {
    return (
      <p className="py-4 text-xs text-[var(--nbos-ink-muted)]">{emptyLabel}</p>
    );
  }

  return (
    <ol className="space-y-4">
      {entries.map((entry, idx) => (
        <li key={entry.id} className="relative flex gap-3">
          {idx < entries.length - 1 && (
            <span
              aria-hidden="true"
              className="absolute bottom-[-18px] left-3.5 top-8 w-px bg-[var(--nbos-divider)]"
            />
          )}
          <div className="relative z-10 shrink-0">
            {entry.actor ? (
              <Avatar name={entry.actor} size="sm" />
            ) : (
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[var(--nbos-ink-secondary)]">
                {entry.icon ?? (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--nbos-accent)]" />
                )}
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <p className="text-xs font-semibold text-[var(--nbos-ink-primary)]">
                  {entry.title}
                </p>
                {entry.badge && (
                  <Badge tone={entry.tone ?? "neutral"}>{entry.badge}</Badge>
                )}
              </div>
              <time className="nbos-mono shrink-0 text-[11px] text-[var(--nbos-ink-muted)]">
                {entry.timestamp}
              </time>
            </div>
            {entry.description && (
              <p className="mt-1 text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                {entry.description}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

export const ActivityFeed = Timeline;
