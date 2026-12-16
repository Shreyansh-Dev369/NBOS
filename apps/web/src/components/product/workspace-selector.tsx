"use client";

import Link from "next/link";
import { Building2, ChevronDown } from "lucide-react";

export interface OrganizationChoice {
  organization_id: string;
  organization_name: string;
  role_name: string;
}

export function OrganizationSwitcher({
  id = "org-switcher",
  organizations,
  activeOrganizationId,
  onSelect,
  newOrganizationHref = "/onboarding",
  onNavigate,
  surface = "shell",
}: {
  id?: string;
  organizations: readonly OrganizationChoice[];
  activeOrganizationId: string;
  onSelect: (orgId: string) => void;
  newOrganizationHref?: string;
  onNavigate?: () => void;
  surface?: "shell" | "light";
}) {
  const isShell = surface === "shell";

  return (
    <div
      className={`space-y-1.5 rounded-[var(--nbos-radius-md)] border p-2.5 ${
        isShell
          ? "border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)]/70"
          : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]"
      }`}
    >
      <label
        htmlFor={id}
        className={`flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.07em] ${
          isShell ? "text-[var(--nbos-shell-muted)]" : "text-[var(--nbos-ink-muted)]"
        }`}
      >
        <Building2 className="h-3 w-3" aria-hidden="true" />
        Workspace
      </label>
      <div className="relative">
        <select
          id={id}
          value={activeOrganizationId}
          onChange={(e) => onSelect(e.target.value)}
          className={`nbos-focusable w-full appearance-none rounded-[var(--nbos-radius-sm)] border py-1.5 pl-2.5 pr-7 text-xs font-semibold ${
            isShell
              ? "border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-bg)] text-[var(--nbos-shell-ink)]"
              : "border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] text-[var(--nbos-ink-primary)]"
          }`}
        >
          {organizations.map((m) => (
            <option key={m.organization_id} value={m.organization_id}>
              {m.organization_name} ({m.role_name})
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className={`pointer-events-none absolute right-2 top-2 h-3.5 w-3.5 ${
            isShell ? "text-[var(--nbos-shell-muted)]" : "text-[var(--nbos-ink-muted)]"
          }`}
        />
      </div>
      {newOrganizationHref && (
        <Link
          href={newOrganizationHref}
          onClick={onNavigate}
          className={`nbos-focusable inline-block rounded-[var(--nbos-radius-xs)] text-[11px] font-semibold hover:underline ${
            isShell ? "text-[var(--nbos-accent-muted)]" : "text-[var(--nbos-accent)]"
          }`}
        >
          + New organization
        </Link>
      )}
    </div>
  );
}

export const WorkspaceSelector = OrganizationSwitcher;
