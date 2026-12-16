"use client";

import { useId } from "react";
import { Check } from "lucide-react";

export function Checkbox({
  id,
  checked,
  onChange,
  label,
  description,
  disabled = false,
  className = "",
}: {
  id?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  className?: string;
}) {
  const autoId = useId();
  const controlId = id ?? autoId;

  return (
    <label
      htmlFor={controlId}
      className={`flex items-start gap-2.5 select-none ${
        disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"
      } ${className}`}
    >
      <span className="relative mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center">
        <input
          id={controlId}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer nbos-focusable h-4 w-4 cursor-pointer appearance-none rounded-[4px] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] transition-colors checked:border-[var(--nbos-accent)] checked:bg-[var(--nbos-accent)] disabled:cursor-not-allowed"
        />
        <Check
          aria-hidden="true"
          className="pointer-events-none absolute h-3 w-3 text-[var(--nbos-accent-contrast)] opacity-0 transition-opacity peer-checked:opacity-100"
          strokeWidth={3}
        />
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-semibold text-[var(--nbos-ink-primary)]">
          {label}
        </span>
        {description && (
          <span className="mt-0.5 block text-[11px] leading-snug text-[var(--nbos-ink-muted)]">
            {description}
          </span>
        )}
      </span>
    </label>
  );
}

export interface RadioOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function RadioGroup<T extends string = string>({
  name,
  label,
  value,
  options,
  onChange,
  orientation = "vertical",
  className = "",
}: {
  name: string;
  label: string;
  value: T;
  options: readonly RadioOption<T>[];
  onChange: (next: T) => void;
  orientation?: "vertical" | "horizontal";
  className?: string;
}) {
  return (
    <fieldset className={`space-y-2 ${className}`}>
      <legend className="text-xs font-semibold text-[var(--nbos-ink-secondary)]">
        {label}
      </legend>
      <div
        className={
          orientation === "horizontal"
            ? "flex flex-wrap gap-3"
            : "flex flex-col gap-2"
        }
      >
        {options.map((opt) => {
          const selected = opt.value === value;
          return (
            <label
              key={opt.value}
              className={`flex items-start gap-2.5 rounded-[var(--nbos-radius-sm)] border px-3 py-2 text-xs transition-colors ${
                opt.disabled
                  ? "cursor-not-allowed opacity-55"
                  : "cursor-pointer"
              } ${
                selected
                  ? "border-[var(--nbos-selected-border)] bg-[var(--nbos-selected-bg)]"
                  : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] hover:bg-[var(--nbos-hover-bg)]"
              }`}
            >
              <input
                type="radio"
                name={name}
                value={opt.value}
                checked={selected}
                disabled={opt.disabled}
                onChange={() => onChange(opt.value)}
                className="nbos-focusable mt-0.5 h-3.5 w-3.5 accent-[var(--nbos-accent)]"
              />
              <span>
                <span className="block font-semibold text-[var(--nbos-ink-primary)]">
                  {opt.label}
                </span>
                {opt.description && (
                  <span className="mt-0.5 block text-[11px] text-[var(--nbos-ink-muted)]">
                    {opt.description}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function Switch({
  id,
  checked,
  onChange,
  label,
  description,
  disabled = false,
  className = "",
}: {
  id?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  className?: string;
}) {
  const autoId = useId();
  const controlId = id ?? autoId;

  return (
    <div className={`flex items-center justify-between gap-4 ${className}`}>
      <label
        htmlFor={controlId}
        className={disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}
      >
        <span className="block text-xs font-semibold text-[var(--nbos-ink-primary)]">
          {label}
        </span>
        {description && (
          <span className="mt-0.5 block text-[11px] text-[var(--nbos-ink-muted)]">
            {description}
          </span>
        )}
      </label>
      <button
        id={controlId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`nbos-focusable relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-[var(--nbos-duration-fast)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
          checked
            ? "border-[var(--nbos-accent)] bg-[var(--nbos-accent)]"
            : "border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-2)]"
        }`}
      >
        <span
          aria-hidden="true"
          className={`inline-block h-3.5 w-3.5 rounded-full bg-[var(--nbos-surface-1)] shadow-xs transition-transform duration-[var(--nbos-duration-fast)] ${
            checked ? "translate-x-[18px]" : "translate-x-[2px]"
          }`}
        />
      </button>
    </div>
  );
}
