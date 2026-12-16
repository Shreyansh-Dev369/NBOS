import Link from "next/link";
import { ChevronRight } from "lucide-react";

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export function Breadcrumbs({
  items,
  className = "",
}: {
  items: readonly BreadcrumbItem[];
  className?: string;
}) {
  return (
    <nav aria-label="Breadcrumb" className={`flex min-w-0 items-center ${className}`}>
      <ol className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={`${item.label}-${idx}`} className="flex min-w-0 items-center gap-1.5">
              {idx > 0 && (
                <ChevronRight
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-[var(--nbos-ink-muted)]"
                />
              )}
              {item.href && !isLast ? (
                <Link
                  href={item.href}
                  className="nbos-focusable truncate rounded-[var(--nbos-radius-xs)] font-medium text-[var(--nbos-ink-muted)] transition-colors hover:text-[var(--nbos-ink-primary)]"
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  aria-current={isLast ? "page" : undefined}
                  className={`truncate ${
                    isLast
                      ? "font-semibold text-[var(--nbos-ink-primary)]"
                      : "font-medium text-[var(--nbos-ink-secondary)]"
                  }`}
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
