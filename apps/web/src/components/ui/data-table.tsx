import type { ReactNode } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right";
  render: (row: T) => ReactNode;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  error = null,
  onRetry,
  emptyTitle = "No records found",
  emptyDescription = "No entries match the current view.",
  emptyAction,
  ariaLabel,
}: {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  ariaLabel?: string;
}) {
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (rows.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] shadow-[var(--nbos-shadow-card)]">
      {/* Desktop tabular layout */}
      <div className="hidden overflow-x-auto md:block">
        <table
          aria-label={ariaLabel}
          className="w-full border-collapse text-left text-sm"
        >
          <thead>
            <tr className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)]/70">
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--nbos-ink-muted)] ${
                    col.align === "right" ? "text-right" : "text-left"
                  }`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                className="transition-colors hover:bg-[var(--nbos-surface-2)]/60"
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-4 py-3.5 text-sm text-[var(--nbos-ink-primary)] ${
                      col.align === "right" ? "text-right nbos-num" : "text-left"
                    }`}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Responsive stacked layout for mobile */}
      <div className="divide-y divide-[var(--nbos-border-subtle)] md:hidden">
        {rows.map((row) => (
          <div key={rowKey(row)} className="space-y-2.5 p-4">
            {columns.map((col) => (
              <div
                key={col.key}
                className="flex items-start justify-between gap-4 text-xs"
              >
                <span className="font-semibold uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                  {col.header}
                </span>
                <span className="text-right text-sm text-[var(--nbos-ink-primary)]">
                  {col.render(row)}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
