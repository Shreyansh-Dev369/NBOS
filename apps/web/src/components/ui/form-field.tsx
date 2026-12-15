import { useId, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes, type ReactNode } from "react";

interface FormFieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
}

export function FormField({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
}: FormFieldProps) {
  const fallbackId = useId();
  const fieldId = htmlFor ?? fallbackId;

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={fieldId}
        className="text-xs font-medium uppercase tracking-[0.04em] text-[var(--nbos-ink-secondary)]"
      >
        {label}
        {required && <span className="ml-1 text-[var(--nbos-danger)]">*</span>}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-xs text-[var(--nbos-danger)]">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-[var(--nbos-ink-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}

const CONTROL_BASE =
  "nbos-focusable w-full rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-3 text-sm text-[var(--nbos-ink-primary)] placeholder:text-[var(--nbos-ink-muted)] transition-colors disabled:bg-[var(--nbos-surface-2)] disabled:opacity-70";

export function Input({
  className = "",
  ...rest
}: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${CONTROL_BASE} h-9 ${className}`} {...rest} />;
}

export function Select({
  className = "",
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`${CONTROL_BASE} h-9 ${className}`} {...rest}>
      {children}
    </select>
  );
}

export function Textarea({
  className = "",
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea className={`${CONTROL_BASE} py-2 min-h-[84px] ${className}`} {...rest} />
  );
}
