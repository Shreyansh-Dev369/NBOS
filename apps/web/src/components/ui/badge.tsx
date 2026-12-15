import type { ReactNode } from "react";

type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger";

const TONE_MAP: Record<BadgeTone, string> = {
  neutral:
    "bg-[var(--nbos-surface-2)] text-[var(--nbos-ink-secondary)] border-[var(--nbos-border-subtle)]",
  accent:
    "bg-[var(--nbos-accent-tint)] text-[var(--nbos-accent)] border-transparent",
  success:
    "bg-[var(--nbos-success-tint)] text-[var(--nbos-success)] border-transparent",
  warning:
    "bg-[var(--nbos-warning-tint)] text-[var(--nbos-warning)] border-transparent",
  danger:
    "bg-[var(--nbos-danger-tint)] text-[var(--nbos-danger)] border-transparent",
};

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: BadgeTone;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[var(--nbos-radius-sm)] border px-2 py-0.5 text-[11px] font-medium tracking-[0.02em] ${TONE_MAP[tone]}`}
    >
      {children}
    </span>
  );
}
