"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { HelpCircle, Keyboard, Layers, Plug } from "lucide-react";
import type { MembershipSummary } from "@/lib/types";

export function HelpPopover({
  activeMembership,
  hasPermission,
}: {
  activeMembership: MembershipSummary;
  hasPermission: (code: string) => boolean;
}) {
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
    <div ref={rootRef} className="relative hidden sm:block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Workspace help and keyboard shortcuts"
        aria-expanded={open}
        aria-haspopup="dialog"
        className="nbos-focusable inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-secondary)] transition-colors hover:bg-[var(--nbos-hover-bg)] cursor-pointer"
      >
        <HelpCircle className="h-4 w-4" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Workspace help and shortcuts"
          className="nbos-animate-dialog absolute right-0 top-11 z-[var(--nbos-z-dropdown)] w-72 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-4 shadow-[var(--nbos-shadow-popover)]"
        >
          <p className="text-xs font-bold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
            Workspace Shortcuts & Help
          </p>

          <div className="mt-3 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-[var(--nbos-ink-secondary)]">
                <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
                Command palette
              </span>
              <kbd className="nbos-mono rounded bg-[var(--nbos-surface-2)] px-1.5 py-0.5 text-[10px]">
                Ctrl/⌘ + K
              </kbd>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--nbos-ink-secondary)]">Global search</span>
              <kbd className="nbos-mono rounded bg-[var(--nbos-surface-2)] px-1.5 py-0.5 text-[10px]">
                /
              </kbd>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--nbos-ink-secondary)]">Close active panel</span>
              <kbd className="nbos-mono rounded bg-[var(--nbos-surface-2)] px-1.5 py-0.5 text-[10px]">
                Esc
              </kbd>
            </div>
          </div>

          <div className="mt-3 border-t border-[var(--nbos-border-subtle)] pt-3 text-xs">
            <p className="font-semibold text-[var(--nbos-ink-primary)]">
              Active Context
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--nbos-ink-muted)]">
              {activeMembership.organization_name} · {activeMembership.role_name} ·{" "}
              {activeMembership.enabled_modules.length} modules enabled
            </p>
          </div>

          <div className="mt-3 space-y-1 border-t border-[var(--nbos-border-subtle)] pt-2.5 text-xs">
            {hasPermission("modules.read") && (
              <Link
                href="/app/modules"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 rounded-[var(--nbos-radius-sm)] px-2 py-1.5 font-medium text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)]"
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                Module registry
              </Link>
            )}
            {hasPermission("integrations.read") && (
              <Link
                href="/app/integrations"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 rounded-[var(--nbos-radius-sm)] px-2 py-1.5 font-medium text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)]"
              >
                <Plug className="h-3.5 w-3.5" aria-hidden="true" />
                Integrations & AI state
              </Link>
            )}
            <Link
              href="/resources"
              onClick={() => setOpen(false)}
              className="block rounded-[var(--nbos-radius-sm)] px-2 py-1.5 font-medium text-[var(--nbos-accent)] hover:bg-[var(--nbos-hover-bg)]"
            >
              NBOS platform guides →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
