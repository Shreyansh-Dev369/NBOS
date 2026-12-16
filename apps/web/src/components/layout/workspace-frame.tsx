import type { ReactNode } from "react";

export function LayoutContainer({
  variant = "workspace",
  className = "",
  children,
}: {
  variant?: "marketing" | "workspace" | "narrow";
  className?: string;
  children: ReactNode;
}) {
  const maxWidthClass =
    variant === "marketing"
      ? "max-w-[var(--nbos-container-marketing)]"
      : variant === "narrow"
        ? "max-w-[var(--nbos-container-narrow)]"
        : "max-w-[var(--nbos-container-workspace)]";

  return (
    <div className={`mx-auto w-full px-4 sm:px-6 lg:px-8 ${maxWidthClass} ${className}`}>
      {children}
    </div>
  );
}

export function WorkspacePageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col justify-between gap-4 border-b border-[var(--nbos-border-subtle)] pb-5 sm:flex-row sm:items-end">
      <div className="min-w-0 space-y-1">
        <h1 className="nbos-page-title">{title}</h1>
        {subtitle && (
          <p className="max-w-2xl text-sm text-[var(--nbos-ink-secondary)]">
            {subtitle}
          </p>
        )}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
