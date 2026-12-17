"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/form-field";

export interface CommandMenuItem {
  id: string;
  label: string;
  group?: string;
  subtitle?: string;
  hint?: string;
  keywords?: string;
  icon?: ReactNode;
  onSelect: () => void;
}

export function CommandMenu({
  open,
  onClose,
  items,
  title = "Command Palette",
  description = "Jump to modules, run quick actions, or manage workspace state.",
  placeholder = "Type a command, action, or module...",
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
  const filtered = useMemo(
    () =>
      items.filter((item) => {
        if (!normalized) return true;
        return (
          item.label.toLowerCase().includes(normalized) ||
          (item.subtitle ?? "").toLowerCase().includes(normalized) ||
          (item.group ?? "").toLowerCase().includes(normalized) ||
          (item.keywords ?? "").toLowerCase().includes(normalized)
        );
      }),
    [items, normalized]
  );

  const grouped = useMemo(() => {
    const map = new Map<string, { item: CommandMenuItem; flatIdx: number }[]>();
    filtered.forEach((item, flatIdx) => {
      const groupName = item.group ?? "Commands";
      const arr = map.get(groupName) ?? [];
      arr.push({ item, flatIdx });
      map.set(groupName, arr);
    });
    return Array.from(map.entries());
  }, [filtered]);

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
            className="pl-9 pr-8"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear command filter"
              onClick={() => {
                setQuery("");
                setSelectedIndex(0);
              }}
              className="nbos-focusable absolute right-2 top-2 rounded p-1 text-[var(--nbos-ink-muted)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div
          role="listbox"
          aria-label="Command results"
          className="max-h-80 overflow-y-auto rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]"
        >
          {filtered.length === 0 ? (
            <p className="p-5 text-center text-xs text-[var(--nbos-ink-muted)]">
              No permitted commands match &ldquo;{query}&rdquo;.
            </p>
          ) : (
            grouped.map(([groupName, entries]) => (
              <div key={groupName} className="border-b border-[var(--nbos-border-subtle)] last:border-b-0">
                <div className="bg-[var(--nbos-surface-2)]/70 px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.07em] text-[var(--nbos-ink-muted)]">
                  {groupName}
                </div>
                <div className="divide-y divide-[var(--nbos-border-subtle)]">
                  {entries.map(({ item, flatIdx }) => {
                    const active = flatIdx === activeIdx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onMouseEnter={() => setSelectedIndex(flatIdx)}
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
                        {item.hint && (
                          <kbd className="nbos-mono shrink-0 rounded-[var(--nbos-radius-xs)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--nbos-ink-muted)]">
                            {item.hint}
                          </kbd>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--nbos-ink-muted)]">
          <span>Permission-scoped commands for your active organization.</span>
          <span className="nbos-mono">↑↓ navigate · ↵ select · Esc close</span>
        </div>
      </div>
    </Dialog>
  );
}
