import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Spinner } from "@/components/ui/spinner";

type IconButtonVariant = "primary" | "dark" | "secondary" | "ghost" | "danger";
type IconButtonSize = "sm" | "md" | "lg";

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
  "aria-label": string;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
  loading?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<IconButtonVariant, string> = {
  primary:
    "bg-[var(--nbos-accent)] text-[var(--nbos-accent-contrast)] border-transparent hover:bg-[var(--nbos-accent-hover)]",
  dark: "bg-[var(--nbos-ink-primary)] text-[var(--nbos-surface-1)] border-transparent hover:opacity-90",
  secondary:
    "bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-secondary)] border-[var(--nbos-border-strong)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)]",
  ghost:
    "bg-transparent text-[var(--nbos-ink-muted)] border-transparent hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)]",
  danger:
    "bg-[var(--nbos-danger-tint)] text-[var(--nbos-danger)] border-[var(--nbos-danger-border)] hover:opacity-90",
};

const SIZE_CLASSES: Record<IconButtonSize, string> = {
  sm: "h-8 w-8",
  md: "h-9 w-9",
  lg: "h-11 w-11",
};

export function IconButton({
  variant = "secondary",
  size = "md",
  loading = false,
  disabled,
  className = "",
  type = "button",
  children,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`nbos-focusable inline-flex shrink-0 items-center justify-center rounded-[var(--nbos-radius-sm)] border transition-colors duration-[var(--nbos-duration-fast)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {loading ? <Spinner size="xs" label="Loading" /> : children}
    </button>
  );
}
