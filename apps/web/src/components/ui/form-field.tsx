import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";

export function ValidationMessage({
  message,
  tone = "error",
  className = "",
}: {
  message?: string;
  tone?: "error" | "success" | "hint";
  className?: string;
}) {
  if (!message) return null;
  if (tone === "hint") {
    return (
      <p className={`text-xs text-[var(--nbos-ink-muted)] ${className}`}>
        {message}
      </p>
    );
  }
  const isSuccess = tone === "success";
  return (
    <p
      role={isSuccess ? "status" : "alert"}
      className={`inline-flex items-center gap-1.5 text-xs font-medium ${
        isSuccess ? "text-[var(--nbos-success)]" : "text-[var(--nbos-danger)]"
      } ${className}`}
    >
      {isSuccess ? (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>{message}</span>
    </p>
  );
}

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
        className="text-xs font-semibold tracking-[0.01em] text-[var(--nbos-ink-secondary)]"
      >
        {label}
        {required && (
          <span className="ml-1 text-[var(--nbos-danger)]" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {error ? (
        <ValidationMessage message={error} tone="error" />
      ) : hint ? (
        <ValidationMessage message={hint} tone="hint" />
      ) : null}
    </div>
  );
}

const CONTROL_BASE =
  "nbos-focusable w-full rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-3 text-sm text-[var(--nbos-ink-primary)] placeholder:text-[var(--nbos-ink-muted)] transition-colors duration-[var(--nbos-duration-fast)] hover:border-[var(--nbos-ink-muted)] disabled:bg-[var(--nbos-disabled-bg)] disabled:border-[var(--nbos-disabled-border)] disabled:text-[var(--nbos-ink-disabled)] aria-[invalid=true]:border-[var(--nbos-danger)]";

export function Input({
  className = "",
  invalid,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={`${CONTROL_BASE} h-9 ${className}`}
      {...rest}
    />
  );
}

export function Select({
  className = "",
  invalid,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <select
      aria-invalid={invalid || undefined}
      className={`${CONTROL_BASE} h-9 ${className}`}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Textarea({
  className = "",
  invalid,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return (
    <textarea
      aria-invalid={invalid || undefined}
      className={`${CONTROL_BASE} min-h-[88px] py-2 ${className}`}
      {...rest}
    />
  );
}
