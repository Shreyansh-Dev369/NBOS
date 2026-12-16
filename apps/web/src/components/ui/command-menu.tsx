"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/form-field";

export interface CommandMenuItem {
  id: string;
  label: string;
  group?: string;
  subtitle?: string;
  hint?: string;
  icon?: ReactNode;
  onSelect: () => void;
}

export function CommandMenu({
  open,
  onClose,
  items,
  title = "Command Menu",
  description = "Search workspace routes and permitted actions.",
  placeholder = "Type a command or route...",
}: {
  open: boolean;
  onClose: () => void;
  items: readonly CommandMenuItem[];
  title?: string;
  description?: string;
  placeholder?: string;
}) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const normalized = query.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (!normalized) return true;
    return (
      item.label.toLowerCase().includes(normalized) ||
      (item.subtitle ?? "").toLowerCase().includes(normalized) ||
      (item.group ?? "").toLowerCase().includes(normalized)
    );
  });

  const activeIdx =
    filtered.length > 0 ? Math.min(selectedIndex, filtered.length - 1) : 0;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (filtered.length === 0) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((i) => (i + 1) % filtered.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((i) => (i - 1 + filtered.length) % filtered.length);
      } else if (e.key === "Enter") {
        const active = filtered[activeIdx];
        if (active) {
          e.preventDefault();
          setQuery("");
          onClose();
          active.onSelect();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, filtered, activeIdx, onClose]);

  const handleClose = () => {
    setQuery("");
    setSelectedIndex(0);
    onClose();
  };

  return (
    <Dialog open={open} title={title} description={description} onClose={handleClose}>
      <div className="space-y-3">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--nbos-ink-muted)]"
          />
          <Input
            autoFocus
            aria-label={placeholder}
            placeholder={placeholder}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            className="pl-9"
          />
        </div>

        <div
          role="listbox"
          aria-label="Command results"
          className="max-h-72 divide-y divide-[var(--nbos-border-subtle)] overflow-y-auto rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)]"
        >
          {filtered.length === 0 ? (
            <p className="p-4 text-xs text-[var(--nbos-ink-muted)]">
              No permitted commands match &ldquo;{query}&rdquo;.
            </p>
          ) : (
            filtered.map((item, idx) => {
              const active = idx === activeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    handleClose();
                    item.onSelect();
                  }}
                  className={`nbos-focusable flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors cursor-pointer ${
                    active
                      ? "bg-[var(--nbos-selected-bg)]"
                      : "hover:bg-[var(--nbos-hover-bg)]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {item.icon}
                    <div className="min-w-0">
                      <span className="block truncate text-xs font-semibold text-[var(--nbos-ink-primary)]">
                        {item.label}
                      </span>
                      {item.subtitle && (
                        <span className="block truncate text-[11px] text-[var(--nbos-ink-muted)]">
                          {item.subtitle}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {item.group && (
                      <span className="nbos-mono text-[10px] text-[var(--nbos-ink-muted)]">
                        {item.group}
                      </span>
                    )}
                    {item.hint && (
                      <kbd className="nbos-mono rounded-[var(--nbos-radius-xs)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--nbos-ink-muted)]">
                        {item.hint}
                      </kbd>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </Dialog>
  );
}
