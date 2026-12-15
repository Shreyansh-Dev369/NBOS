"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

export function Dialog({
  open,
  title,
  description,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nbos-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] shadow-lg">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--nbos-border-subtle)] px-5 py-4">
          <div>
            <h2
              id="nbos-dialog-title"
              className="text-base font-semibold text-[var(--nbos-ink-primary)]"
            >
              {title}
            </h2>
            {description && (
              <p className="mt-0.5 text-xs text-[var(--nbos-ink-muted)]">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="nbos-focusable rounded-[var(--nbos-radius-sm)] p-1 text-[var(--nbos-ink-muted)] hover:bg-[var(--nbos-surface-2)] hover:text-[var(--nbos-ink-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
