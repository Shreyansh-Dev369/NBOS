type ProgressTone = "accent" | "success" | "warning" | "danger";

const FILL_MAP: Record<ProgressTone, string> = {
  accent: "bg-[var(--nbos-accent)]",
  success: "bg-[var(--nbos-success)]",
  warning: "bg-[var(--nbos-warning)]",
  danger: "bg-[var(--nbos-danger)]",
};

export function ProgressBar({
  value,
  max = 100,
  label,
  showValue = true,
  tone = "accent",
  size = "md",
  className = "",
}: {
  value: number;
  max?: number;
  label?: string;
  showValue?: boolean;
  tone?: ProgressTone;
  size?: "sm" | "md";
  className?: string;
}) {
  const safeMax = Math.max(1, max);
  const clamped = Math.min(safeMax, Math.max(0, value));
  const pct = Math.round((clamped / safeMax) * 100);

  return (
    <div className={`space-y-1.5 ${className}`}>
      {(label || showValue) && (
        <div className="flex items-center justify-between gap-2 text-xs">
          {label && (
            <span className="font-medium text-[var(--nbos-ink-secondary)]">
              {label}
            </span>
          )}
          {showValue && (
            <span className="nbos-mono font-semibold text-[var(--nbos-ink-primary)]">
              {pct}%
            </span>
          )}
        </div>
      )}
      <div
        role="progressbar"
        aria-label={label ?? "Progress"}
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        className={`w-full overflow-hidden rounded-full bg-[var(--nbos-surface-2)] ${
          size === "sm" ? "h-1.5" : "h-2"
        }`}
      >
        <div
          className={`h-full rounded-full transition-all duration-[var(--nbos-duration-standard)] ${FILL_MAP[tone]}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
