import { Badge } from "@/components/ui/badge";
import { StatusIndicator } from "@/components/ui/status-indicator";

export type ModuleState = "enabled" | "disabled" | "restricted" | "planned";

export function ModuleStatusIndicator({
  name,
  code,
  state,
  dependencyNote,
}: {
  name: string;
  code: string;
  state: ModuleState;
  dependencyNote?: string;
}) {
  const tone =
    state === "enabled"
      ? "connected"
      : state === "restricted"
        ? "warning"
        : state === "planned"
          ? "info"
          : "idle";

  const label =
    state === "enabled"
      ? "Active"
      : state === "restricted"
        ? "Permission Required"
        : state === "planned"
          ? "Planned"
          : "Disabled";

  return (
    <div className="flex items-center justify-between gap-3 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-3.5 py-2.5">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate text-xs font-bold text-[var(--nbos-ink-primary)]">
            {name}
          </span>
          <span className="nbos-mono text-[10px] text-[var(--nbos-ink-muted)]">
            {code}
          </span>
        </div>
        {dependencyNote && (
          <p className="mt-0.5 text-[11px] text-[var(--nbos-ink-muted)]">
            {dependencyNote}
          </p>
        )}
      </div>
      {state === "planned" ? (
        <Badge tone="info">{label}</Badge>
      ) : (
        <StatusIndicator tone={tone} label={label} />
      )}
    </div>
  );
}
