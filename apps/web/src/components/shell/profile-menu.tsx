"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Building2,
  ChevronDown,
  LogOut,
  Moon,
  Palette,
  PanelLeft,
  Settings,
  Sun,
  UserCog,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { useTheme } from "@/lib/theme-context";
import type { MembershipSummary, UserSummary } from "@/lib/types";

export function ProfileMenu({
  user,
  activeMembership,
  hasPermission,
  canInspectDesignSystem,
  sidebarCollapsed,
  onToggleSidebar,
  onLogout,
  onOpenChange,
}: {
  user: UserSummary;
  activeMembership: MembershipSummary;
  hasPermission: (code: string) => boolean;
  canInspectDesignSystem: boolean;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  onLogout: () => Promise<void>;
  onOpenChange?: (open: boolean) => void;
}) {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          onOpenChange?.(next);
        }}
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        className="nbos-focusable inline-flex h-9 items-center gap-2 rounded-full border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] py-1 pl-1 pr-2.5 text-xs transition-colors hover:border-[var(--nbos-border-strong)] cursor-pointer"
      >
        <Avatar name={user.full_name} size="sm" status="online" />
        <span className="hidden max-w-[120px] truncate font-semibold text-[var(--nbos-ink-primary)] sm:inline">
          {user.full_name}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`h-3.5 w-3.5 text-[var(--nbos-ink-muted)] transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Account and workspace preferences"
          className="nbos-animate-dialog absolute right-0 top-11 z-[var(--nbos-z-dropdown)] w-72 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-3 shadow-[var(--nbos-shadow-popover)]"
        >
          <div className="border-b border-[var(--nbos-border-subtle)] pb-3">
            <div className="flex items-center gap-2.5">
              <Avatar name={user.full_name} size="md" />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[var(--nbos-ink-primary)]">
                  {user.full_name}
                </p>
                <p className="truncate text-[11px] text-[var(--nbos-ink-muted)]">
                  {user.email}
                </p>
              </div>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <Badge tone="accent">{activeMembership.role_name}</Badge>
              <span className="nbos-mono truncate text-[10px] text-[var(--nbos-ink-muted)]">
                {activeMembership.organization_name}
              </span>
            </div>
          </div>

          <div className="mt-2 space-y-0.5 text-xs">
            <Link
              href="/app/settings?tab=personal"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="nbos-focusable flex items-center gap-2.5 rounded-[var(--nbos-radius-sm)] px-2.5 py-2 font-medium text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)]"
            >
              <UserCog className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Profile & personal preferences</span>
            </Link>

            {hasPermission("org.read") && (
              <Link
                href="/app/settings?tab=organization"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="nbos-focusable flex items-center gap-2.5 rounded-[var(--nbos-radius-sm)] px-2.5 py-2 font-medium text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)]"
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Organization settings</span>
              </Link>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => toggleTheme()}
              className="nbos-focusable flex w-full items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] px-2.5 py-2 text-left font-medium text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)] cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                {theme === "light" ? (
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Theme</span>
              </span>
              <span className="nbos-mono text-[10px] uppercase text-[var(--nbos-ink-muted)]">
                {theme}
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => onToggleSidebar()}
              className="nbos-focusable hidden w-full items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] px-2.5 py-2 text-left font-medium text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)] lg:flex cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <PanelLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sidebar layout</span>
              </span>
              <span className="nbos-mono text-[10px] uppercase text-[var(--nbos-ink-muted)]">
                {sidebarCollapsed ? "Collapsed" : "Expanded"}
              </span>
            </button>

            {canInspectDesignSystem && (
              <Link
                href="/app/design-system"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="nbos-focusable flex items-center gap-2.5 rounded-[var(--nbos-radius-sm)] px-2.5 py-2 font-medium text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)]"
              >
                <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Design system inspector</span>
              </Link>
            )}

            <Link
              href="/onboarding"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="nbos-focusable flex items-center gap-2.5 rounded-[var(--nbos-radius-sm)] px-2.5 py-2 font-medium text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)]"
            >
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create or join workspace</span>
            </Link>

            <div className="my-1 border-t border-[var(--nbos-border-subtle)] pt-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  void onLogout().then(() => router.push("/login"));
                }}
                className="nbos-focusable flex w-full items-center gap-2.5 rounded-[var(--nbos-radius-sm)] px-2.5 py-2 text-left font-semibold text-[var(--nbos-danger)] hover:bg-[var(--nbos-danger-tint)] cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
