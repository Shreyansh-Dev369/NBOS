import type { ButtonHTMLAttributes, ReactNode } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "dark";
type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--nbos-accent)] text-[var(--nbos-accent-contrast)] border border-transparent hover:bg-[var(--nbos-accent-hover)] shadow-[0_1px_2px_rgba(17,19,24,0.08)]",
  dark:
    "bg-[var(--nbos-ink-primary)] text-[var(--nbos-surface-1)] border border-transparent hover:opacity-90",
  secondary:
    "bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-primary)] border border-[var(--nbos-border-strong)] hover:bg-[var(--nbos-surface-2)]",
  ghost:
    "bg-transparent text-[var(--nbos-ink-secondary)] border border-transparent hover:bg-[var(--nbos-surface-2)] hover:text-[var(--nbos-ink-primary)]",
  danger:
    "bg-[var(--nbos-danger)] text-white border border-transparent hover:opacity-90",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs font-semibold",
  md: "h-9 px-4 text-sm font-semibold",
  lg: "h-11 px-5 text-sm font-semibold",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  className = "",
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`nbos-focusable inline-flex items-center justify-center gap-2 rounded-[var(--nbos-radius-sm)] transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      {children}
    </button>
  );
}
