"use client";

import type { InputHTMLAttributes } from "react";
import { Search, X } from "lucide-react";

export function SearchField({
  value,
  onChange,
  onClear,
  shortcutHint,
  placeholder = "Search...",
  className = "",
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> & {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  shortcutHint?: string;
}) {
  return (
    <div className={`relative flex items-center ${className}`}>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--nbos-ink-muted)]"
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="nbos-focusable h-9 w-full rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] pl-8 pr-12 text-xs text-[var(--nbos-ink-primary)] placeholder:text-[var(--nbos-ink-muted)] transition-colors hover:border-[var(--nbos-ink-muted)]"
        {...rest}
      />
      <div className="absolute right-2 flex items-center gap-1">
        {value ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              onChange("");
              onClear?.();
            }}
            className="nbos-focusable rounded-[var(--nbos-radius-xs)] p-0.5 text-[var(--nbos-ink-muted)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : shortcutHint ? (
          <kbd className="nbos-mono rounded-[var(--nbos-radius-xs)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--nbos-ink-muted)]">
            {shortcutHint}
          </kbd>
        ) : null}
      </div>
    </div>
  );
}
