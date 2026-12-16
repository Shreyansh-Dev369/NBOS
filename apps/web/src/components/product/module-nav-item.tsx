import Link from "next/link";
import type { ReactNode } from "react";

export function ModuleNavItem({
  href,
  label,
  icon,
  active = false,
  collapsed = false,
  badge,
  onClick,
}: {
  href: string;
  label: string;
  icon: ReactNode;
  active?: boolean;
  collapsed?: boolean;
  badge?: string | number;
  onClick?: () => void;
}) {
  return (
    <Link
      href={href}
      title={collapsed ? label : undefined}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`nbos-focusable group relative flex items-center gap-2.5 rounded-[var(--nbos-radius-sm)] px-3 py-2 text-[13px] transition-colors duration-[var(--nbos-duration-fast)] ${
        collapsed ? "justify-center px-2" : ""
      } ${
        active
          ? "bg-[var(--nbos-shell-active)] font-semibold text-[var(--nbos-shell-ink)]"
          : "font-medium text-[var(--nbos-shell-muted)] hover:bg-[var(--nbos-shell-hover)] hover:text-[var(--nbos-shell-ink)]"
      }`}
    >
      {active && (
        <span
          aria-hidden="true"
          className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[var(--nbos-accent-muted)]"
        />
      )}
      <span
        className={`shrink-0 transition-colors ${
          active
            ? "text-[var(--nbos-accent-muted)]"
            : "text-[var(--nbos-shell-muted)] group-hover:text-[var(--nbos-shell-ink)]"
        }`}
      >
        {icon}
      </span>
      {!collapsed && <span className="truncate">{label}</span>}
      {!collapsed && badge !== undefined && (
        <span className="nbos-mono ml-auto rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-shell-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--nbos-shell-ink)]">
          {badge}
        </span>
      )}
    </Link>
  );
}
