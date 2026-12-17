"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Building2, Check, ChevronDown, Plus } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip } from "@/components/ui/tooltip";

export interface OrganizationChoice {
  organization_id: string;
  organization_name: string;
  organization_slug?: string;
  role_name: string;
}

function getOrgInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "NB";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
}

export function OrganizationSwitcher({
  id = "org-switcher",
  organizations,
  activeOrganizationId,
  onSelect,
  newOrganizationHref = "/onboarding",
  onNavigate,
  surface = "shell",
  collapsed = false,
  switching = false,
}: {
  id?: string;
  organizations: readonly OrganizationChoice[];
  activeOrganizationId: string;
  onSelect: (orgId: string) => void | Promise<void>;
  newOrganizationHref?: string;
  onNavigate?: () => void;
  surface?: "shell" | "light";
  collapsed?: boolean;
  switching?: boolean;
}) {
  const isShell = surface === "shell";
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxId = useId();

  const active =
    organizations.find((m) => m.organization_id === activeOrganizationId) ??
    organizations[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const moveFocus = (dir: 1 | -1, current: HTMLButtonElement) => {
    const items = Array.from(
      rootRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? []
    );
    const idx = items.indexOf(current);
    if (idx === -1 || items.length === 0) return;
    items[(idx + dir + items.length) % items.length]?.focus();
  };

  const activeInitials = getOrgInitials(active?.organization_name ?? "NBOS");

  const renderDropdownPanel = () => (
    <div
      id={listboxId}
      role="listbox"
      aria-label="Available workspaces"
      className={`nbos-animate-dialog z-[var(--nbos-z-dropdown)] rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-1.5 text-[var(--nbos-ink-primary)] shadow-[var(--nbos-shadow-popover)] ${
        collapsed
          ? "fixed left-[78px] top-16 w-68"
          : "absolute left-0 right-0 top-full mt-1.5 min-w-[252px]"
      }`}
    >
      <div className="px-2.5 py-1.5">
        <p className="text-[10px] font-bold uppercase tracking-[0.07em] text-[var(--nbos-ink-muted)]">
          Organizations ({organizations.length})
        </p>
      </div>
      <div className="max-h-56 space-y-0.5 overflow-y-auto">
        {organizations.map((m) => {
          const selected = m.organization_id === activeOrganizationId;
          const initials = getOrgInitials(m.organization_name);
          return (
            <button
              key={m.organization_id}
              type="button"
              role="option"
              aria-selected={selected}
              disabled={switching}
              onClick={() => {
                setOpen(false);
                if (!selected) {
                  void onSelect(m.organization_id);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  moveFocus(1, e.currentTarget);
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  moveFocus(-1, e.currentTarget);
                }
              }}
              className={`nbos-focusable flex w-full items-center gap-2.5 rounded-[var(--nbos-radius-sm)] px-2.5 py-2 text-left transition-colors cursor-pointer ${
                selected
                  ? "bg-[var(--nbos-selected-bg)] text-[var(--nbos-ink-primary)]"
                  : "hover:bg-[var(--nbos-hover-bg)]"
              }`}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-shell-bg)] text-[10px] font-extrabold text-[var(--nbos-shell-ink)]">
                {initials}
              </span>
              <div className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-[var(--nbos-ink-primary)]">
                  {m.organization_name}
                </span>
                <span className="nbos-mono block truncate text-[10px] text-[var(--nbos-ink-muted)]">
                  {m.organization_slug ? `/${m.organization_slug} · ` : ""}
                  {m.role_name}
                </span>
              </div>
              {selected && (
                <Check
                  className="h-3.5 w-3.5 shrink-0 text-[var(--nbos-accent)]"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>

      {newOrganizationHref && (
        <div className="mt-1.5 border-t border-[var(--nbos-border-subtle)] pt-1.5">
          <Link
            href={newOrganizationHref}
            onClick={() => {
              setOpen(false);
              onNavigate?.();
            }}
            className="nbos-focusable flex items-center gap-2 rounded-[var(--nbos-radius-sm)] px-2.5 py-1.5 text-xs font-semibold text-[var(--nbos-accent)] hover:bg-[var(--nbos-hover-bg)]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Create or join organization</span>
          </Link>
        </div>
      )}
    </div>
  );

  if (collapsed) {
    return (
      <div ref={rootRef} className="relative flex justify-center">
        <Tooltip
          content={`${active?.organization_name ?? "Workspace"} (${active?.role_name ?? ""})`}
          side="right"
        >
          <button
            id={id}
            ref={triggerRef}
            type="button"
            aria-label={`Switch workspace: ${active?.organization_name ?? "Workspace"}`}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={listboxId}
            onClick={() => setOpen((o) => !o)}
            className="nbos-focusable flex h-10 w-10 items-center justify-center rounded-[var(--nbos-radius-md)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] text-xs font-extrabold text-[var(--nbos-shell-ink)] transition-colors hover:border-[var(--nbos-shell-muted)] cursor-pointer"
          >
            {switching ? <Spinner size="xs" /> : activeInitials}
          </button>
        </Tooltip>
        {open && renderDropdownPanel()}
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className={`relative space-y-1.5 rounded-[var(--nbos-radius-md)] border p-2.5 ${
        isShell
          ? "border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)]/70"
          : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.07em] ${
            isShell ? "text-[var(--nbos-shell-muted)]" : "text-[var(--nbos-ink-muted)]"
          }`}
        >
          <Building2 className="h-3 w-3" aria-hidden="true" />
          Workspace
        </span>
        {active?.organization_slug && (
          <span
            className={`nbos-mono truncate text-[10px] ${
              isShell ? "text-[var(--nbos-shell-muted)]" : "text-[var(--nbos-ink-muted)]"
            }`}
          >
            /{active.organization_slug}
          </span>
        )}
      </div>

      <button
        id={id}
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label="Active workspace organization"
        onClick={() => setOpen((o) => !o)}
        className={`nbos-focusable flex w-full items-center gap-2.5 rounded-[var(--nbos-radius-sm)] border px-2 py-1.5 text-left transition-colors cursor-pointer ${
          isShell
            ? "border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-bg)] text-[var(--nbos-shell-ink)] hover:border-[var(--nbos-shell-muted)]"
            : "border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] text-[var(--nbos-ink-primary)] hover:border-[var(--nbos-accent)]"
        }`}
      >
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--nbos-radius-xs)] text-[10px] font-extrabold ${
            isShell
              ? "bg-[var(--nbos-shell-badge-bg)] text-[var(--nbos-shell-badge-ink)]"
              : "bg-[var(--nbos-shell-bg)] text-[var(--nbos-shell-ink)]"
          }`}
        >
          {switching ? <Spinner size="xs" /> : activeInitials}
        </span>
        <div className="min-w-0 flex-1">
          <span className="block truncate text-xs font-bold">
            {active?.organization_name ?? "Select workspace"}
          </span>
          <span
            className={`block truncate text-[10px] ${
              isShell ? "text-[var(--nbos-shell-muted)]" : "text-[var(--nbos-ink-muted)]"
            }`}
          >
            {switching ? "Switching tenant context..." : active?.role_name ?? "Member"}
          </span>
        </div>
        <ChevronDown
          aria-hidden="true"
          className={`h-3.5 w-3.5 shrink-0 transition-transform ${
            open ? "rotate-180" : ""
          } ${isShell ? "text-[var(--nbos-shell-muted)]" : "text-[var(--nbos-ink-muted)]"}`}
        />
      </button>

      {open && renderDropdownPanel()}
    </div>
  );
}

export const WorkspaceSelector = OrganizationSwitcher;
