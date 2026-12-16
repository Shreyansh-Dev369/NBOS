export type StatusTone =
  | "connected"
  | "info"
  | "pending"
  | "warning"
  | "error"
  | "idle";

const DOT_MAP: Record<StatusTone, string> = {
  connected: "bg-[var(--nbos-success)]",
  info: "bg-[var(--nbos-info)]",
  pending: "bg-[var(--nbos-accent)]",
  warning: "bg-[var(--nbos-warning)]",
  error: "bg-[var(--nbos-danger)]",
  idle: "bg-[var(--nbos-ink-muted)]",
};

const TEXT_MAP: Record<StatusTone, string> = {
  connected: "text-[var(--nbos-success)]",
  info: "text-[var(--nbos-info)]",
  pending: "text-[var(--nbos-accent)]",
  warning: "text-[var(--nbos-warning)]",
  error: "text-[var(--nbos-danger)]",
  idle: "text-[var(--nbos-ink-muted)]",
};

export function StatusIndicator({
  tone = "idle",
  label,
  mono = false,
  className = "",
}: {
  tone?: StatusTone;
  label: string;
  mono?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
        mono ? "nbos-mono" : ""
      } ${TEXT_MAP[tone]} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`inline-block h-2 w-2 shrink-0 rounded-full ${DOT_MAP[tone]}`}
      />
      <span>{label}</span>
    </span>
  );
}
