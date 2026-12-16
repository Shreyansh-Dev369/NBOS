"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Drawer({
  open,
  title,
  description,
  side = "right",
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  side?: "right" | "left";
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const prevFocus =
      typeof document !== "undefined"
        ? (document.activeElement as HTMLElement | null)
        : null;
    const panel = panelRef.current;
    panel?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      prevFocus?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={`fixed inset-0 z-[var(--nbos-z-drawer)] flex bg-[#0d0e11]/55 backdrop-blur-[2px] ${
        side === "right" ? "justify-end" : "justify-start"
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={`nbos-animate-drawer flex h-full w-full max-w-md flex-col bg-[var(--nbos-surface-1)] shadow-[var(--nbos-shadow-frame)] ${
          side === "right"
            ? "border-l border-[var(--nbos-border-strong)]"
            : "border-r border-[var(--nbos-border-strong)]"
        }`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--nbos-border-subtle)] px-6 py-4">
          <div>
            <h2
              id={titleId}
              className="text-base font-bold text-[var(--nbos-ink-primary)]"
            >
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-xs text-[var(--nbos-ink-muted)]">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="nbos-focusable rounded-[var(--nbos-radius-sm)] p-1.5 text-[var(--nbos-ink-muted)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  );
}
