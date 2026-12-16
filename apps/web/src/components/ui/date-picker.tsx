"use client";

import { useId } from "react";
import { Calendar, X } from "lucide-react";

export function DatePicker({
  id,
  label,
  value,
  onChange,
  min,
  max,
  clearable = true,
  disabled = false,
  className = "",
}: {
  id?: string;
  label?: string;
  value: string;
  onChange: (next: string) => void;
  min?: string;
  max?: string;
  clearable?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const autoId = useId();
  const fieldId = id ?? autoId;

  return (
    <div className={`relative inline-flex items-center ${className}`}>
      <Calendar
        aria-hidden="true"
        className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--nbos-ink-muted)]"
      />
      <input
        id={fieldId}
        type="date"
        aria-label={label ?? "Select date"}
        value={value}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={`nbos-focusable nbos-mono h-9 w-full rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] pl-8 text-xs text-[var(--nbos-ink-primary)] transition-colors hover:border-[var(--nbos-ink-muted)] disabled:cursor-not-allowed disabled:bg-[var(--nbos-disabled-bg)] ${
          clearable && value ? "pr-7" : "pr-2.5"
        }`}
      />
      {clearable && value && !disabled && (
        <button
          type="button"
          aria-label="Clear date"
          onClick={() => onChange("")}
          className="nbos-focusable absolute right-1.5 rounded-[var(--nbos-radius-xs)] p-0.5 text-[var(--nbos-ink-muted)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)] cursor-pointer"
        >
          <X className="h-3 w-3" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
