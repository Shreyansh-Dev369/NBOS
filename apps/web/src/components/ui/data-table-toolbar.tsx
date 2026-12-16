"use client";

import type { ReactNode } from "react";
import { SearchField } from "@/components/ui/search-field";

export function DataTableToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder = "Filter records...",
  filters,
  actions,
  resultSummary,
}: {
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  filters?: ReactNode;
  actions?: ReactNode;
  resultSummary?: string;
}) {
  return (
    <div className="flex flex-col justify-between gap-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {typeof searchValue === "string" && onSearchChange && (
          <SearchField
            value={searchValue}
            onChange={onSearchChange}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="w-full sm:w-64"
          />
        )}
        {filters}
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
        {resultSummary && (
          <span className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
            {resultSummary}
          </span>
        )}
        {actions}
      </div>
    </div>
  );
}
