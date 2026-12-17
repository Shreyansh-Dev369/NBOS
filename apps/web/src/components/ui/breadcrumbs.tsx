import Link from "next/link";
import { ChevronRight } from "lucide-react";

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export function Breadcrumbs({
  items,
  className = "",
  compactMobile = false,
}: {
  items: readonly BreadcrumbItem[];
  className?: string;
  compactMobile?: boolean;
}) {
  return (
    <nav aria-label="Breadcrumb" className={`flex min-w-0 items-center ${className}`}>
      <ol
        className={`flex min-w-0 items-center gap-1.5 text-xs ${
          compactMobile ? "flex-nowrap overflow-hidden" : "flex-wrap"
        }`}
      >
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          const isMiddleOnCompact =
            compactMobile && items.length > 2 && idx > 0 && !isLast;
          return (
            <li
              key={`${item.label}-${idx}`}
              className={`min-w-0 items-center gap-1.5 ${
                isMiddleOnCompact ? "hidden sm:flex" : "flex"
              } ${isLast ? "min-w-0 flex-1 sm:flex-initial" : "shrink-0"}`}
            >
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
