import type { ReactNode } from "react";
import { EmptyState, LoadingState } from "@/components/ui/state-view";

export interface ChartLegendItem {
  label: string;
  colorClass: string;
}

export function ChartContainer({
  title,
  subtitle,
  legend,
  action,
  loading = false,
  empty = false,
  emptyTitle = "No telemetry yet",
  emptyDescription = "Recorded transactions and operational events will appear here.",
  children,
  className = "",
}: {
  title: string;
  subtitle?: string;
  legend?: readonly ChartLegendItem[];
  action?: ReactNode;
  loading?: boolean;
  empty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`min-w-0 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-5 shadow-[var(--nbos-shadow-card)] ${className}`}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold tracking-[-0.01em] text-[var(--nbos-ink-primary)]">
            {title}
          </h3>
          {subtitle && (
            <p className="mt-0.5 text-xs text-[var(--nbos-ink-muted)]">
              {subtitle}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {legend && legend.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-[var(--nbos-ink-secondary)]">
              {legend.map((item) => (
                <span key={item.label} className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${item.colorClass}`}
                  />
                  {item.label}
                </span>
              ))}
            </div>
          )}
          {action}
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading chart data..." />
      ) : empty ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        children
      )}
    </section>
  );
}
