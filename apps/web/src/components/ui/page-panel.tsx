import type { ReactNode } from "react";

export function PagePanel({
  title,
  subtitle,
  action,
  children,
  className = "",
  padded = true,
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <section
      className={`min-w-0 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] shadow-[var(--nbos-shadow-card)] ${
        padded ? "p-5" : ""
      } ${className}`}
    >
      {(title || action) && (
        <div
          className={`flex flex-wrap items-start justify-between gap-3 ${
            padded ? "mb-4" : "border-b border-[var(--nbos-border-subtle)] px-5 py-4"
          }`}
        >
          <div className="min-w-0">
            {title && (
              <h2 className="text-sm font-bold tracking-[-0.01em] text-[var(--nbos-ink-primary)]">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-0.5 text-xs text-[var(--nbos-ink-muted)]">
                {subtitle}
              </p>
            )}
          </div>
          {action ? <div className="min-w-0 max-w-full">{action}</div> : null}
        </div>
      )}
      {children}
    </section>
  );
}
