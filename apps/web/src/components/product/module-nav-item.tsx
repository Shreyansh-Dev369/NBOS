"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Tooltip } from "@/components/ui/tooltip";

export function ModuleNavItem({
  href,
  label,
  icon,
  active = false,
  collapsed = false,
  badge,
  status = "active",
  statusNote,
  onClick,
}: {
  href: string;
  label: string;
  icon: ReactNode;
  active?: boolean;
  collapsed?: boolean;
  badge?: string | number;
  status?: "active" | "planned";
  statusNote?: string;
  onClick?: () => void;
}) {
  if (status === "planned") {
    const plannedNode = (
      <div
        aria-disabled="true"
        data-status="planned"
        className={`flex items-center gap-2.5 rounded-[var(--nbos-radius-sm)] px-3 py-2 text-[13px] font-medium text-[var(--nbos-shell-muted)]/65 cursor-not-allowed ${
          collapsed ? "justify-center px-2" : ""
        }`}
      >
        <span className="shrink-0 opacity-75">{icon}</span>
        {!collapsed && (
          <>
            <span className="truncate">{label}</span>
            <span className="nbos-mono ml-auto rounded-[var(--nbos-radius-xs)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.04em] text-[var(--nbos-shell-muted)]">
              Planned
            </span>
          </>
        )}
      </div>
    );

    if (collapsed) {
      return (
        <Tooltip
          content={`${label} · ${statusNote ?? "Planned"}`}
          side="right"
          className="w-full"
        >
          <span className="block w-full">{plannedNode}</span>
        </Tooltip>
      );
    }
    return plannedNode;
  }

  const linkNode = (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? label : undefined}
      data-nav-item="true"
      className={`nbos-focusable group relative flex w-full items-center gap-2.5 rounded-[var(--nbos-radius-sm)] px-3 py-2 text-[13px] transition-colors duration-[var(--nbos-duration-fast)] ${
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

  if (collapsed) {
    return (
      <Tooltip content={label} side="right" className="w-full">
        {linkNode}
      </Tooltip>
    );
  }

  return linkNode;
}
