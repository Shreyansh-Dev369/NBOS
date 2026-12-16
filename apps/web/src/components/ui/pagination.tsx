import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Pagination({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  totalItems?: number;
  pageSize?: number;
  onPageChange: (nextPage: number) => void;
}) {
  const safeTotal = Math.max(1, totalPages);
  const start =
    typeof totalItems === "number" && typeof pageSize === "number" && totalItems > 0
      ? (page - 1) * pageSize + 1
      : null;
  const end =
    typeof totalItems === "number" && typeof pageSize === "number" && totalItems > 0
      ? Math.min(totalItems, page * pageSize)
      : null;

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-[var(--nbos-ink-muted)]"
    >
      <p className="nbos-mono">
        {start !== null && end !== null && typeof totalItems === "number"
          ? `Showing ${start}-${end} of ${totalItems}`
          : `Page ${page} of ${safeTotal}`}
      </p>
      <div className="flex items-center gap-1.5">
        <Button
          size="sm"
          variant="secondary"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Previous
        </Button>
        <span className="nbos-mono px-2 font-semibold text-[var(--nbos-ink-primary)]">
          {page} / {safeTotal}
        </span>
        <Button
          size="sm"
          variant="secondary"
          disabled={page >= safeTotal}
          onClick={() => onPageChange(Math.min(safeTotal, page + 1))}
          aria-label="Next page"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
