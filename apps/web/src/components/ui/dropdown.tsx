"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

export interface MenuActionItem {
  id: string;
  label: string;
  icon?: ReactNode;
  shortcut?: string;
  tone?: "default" | "danger";
  disabled?: boolean;
  onSelect: () => void;
}

export function DropdownMenu({
  label,
  items,
  align = "left",
  trigger,
}: {
  label: string;
  items: readonly MenuActionItem[];
  align?: "left" | "right";
  trigger?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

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

  const moveFocus = (dir: 1 | -1, currentBtn: HTMLButtonElement) => {
    const btns = Array.from(
      rootRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)'
      ) ?? []
    );
    const idx = btns.indexOf(currentBtn);
    if (idx === -1 || btns.length === 0) return;
    btns[(idx + dir + btns.length) % btns.length]?.focus();
  };

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="nbos-focusable inline-flex h-9 items-center gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-3 text-xs font-semibold text-[var(--nbos-ink-primary)] transition-colors hover:bg-[var(--nbos-hover-bg)] cursor-pointer"
      >
        {trigger ?? (
          <>
            <span>{label}</span>
            <ChevronDown
              aria-hidden="true"
              className={`h-3.5 w-3.5 text-[var(--nbos-ink-muted)] transition-transform ${
                open ? "rotate-180" : ""
              }`}
            />
          </>
        )}
      </button>

      {open && (
        <div
          role="menu"
          aria-label={label}
          className={`nbos-animate-dialog absolute top-full z-[var(--nbos-z-dropdown)] mt-1.5 min-w-[200px] rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-1 shadow-[var(--nbos-shadow-popover)] ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                item.onSelect();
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
              className={`nbos-focusable flex w-full items-center justify-between gap-3 rounded-[var(--nbos-radius-sm)] px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                item.tone === "danger"
                  ? "text-[var(--nbos-danger)] hover:bg-[var(--nbos-danger-tint)]"
                  : "text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-hover-bg)]"
              }`}
            >
              <span className="flex items-center gap-2">
                {item.icon}
                <span>{item.label}</span>
              </span>
              {item.shortcut && (
                <kbd className="nbos-mono text-[10px] text-[var(--nbos-ink-muted)]">
                  {item.shortcut}
                </kbd>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ContextMenu({
  items,
  label = "Context actions",
  children,
}: {
  items: readonly MenuActionItem[];
  label?: string;
  children: ReactNode;
}) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pos) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setPos(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPos(null);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [pos]);

  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        setPos({ x: e.clientX, y: e.clientY });
      }}
    >
      {children}
      {pos && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          style={{ left: pos.x, top: pos.y }}
          className="fixed z-[var(--nbos-z-dropdown)] min-w-[180px] rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-1 shadow-[var(--nbos-shadow-popover)]"
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                setPos(null);
                item.onSelect();
              }}
              className={`nbos-focusable flex w-full items-center gap-2 rounded-[var(--nbos-radius-sm)] px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer disabled:opacity-45 ${
                item.tone === "danger"
                  ? "text-[var(--nbos-danger)] hover:bg-[var(--nbos-danger-tint)]"
                  : "text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-hover-bg)]"
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
