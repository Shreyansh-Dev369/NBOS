import type { ReactNode } from "react";

type BadgeTone = "neutral" | "accent" | "info" | "success" | "warning" | "danger";

const TONE_MAP: Record<BadgeTone, string> = {
  neutral:
    "bg-[var(--nbos-surface-2)] text-[var(--nbos-ink-secondary)] border-[var(--nbos-border-subtle)]",
  accent:
    "bg-[var(--nbos-accent-tint)] text-[var(--nbos-accent)] border-[var(--nbos-info-border)]/40",
  info: "bg-[var(--nbos-info-tint)] text-[var(--nbos-info)] border-[var(--nbos-info-border)]/50",
  success:
    "bg-[var(--nbos-success-tint)] text-[var(--nbos-success)] border-[var(--nbos-success-border)]/40",
  warning:
    "bg-[var(--nbos-warning-tint)] text-[var(--nbos-warning)] border-[var(--nbos-warning-border)]/50",
  danger:
    "bg-[var(--nbos-danger-tint)] text-[var(--nbos-danger)] border-[var(--nbos-danger-border)]/50",
};

export function Badge({
  tone = "neutral",
  className = "",
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[var(--nbos-radius-sm)] border px-2 py-0.5 text-[11px] font-semibold tracking-[0.01em] ${TONE_MAP[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
