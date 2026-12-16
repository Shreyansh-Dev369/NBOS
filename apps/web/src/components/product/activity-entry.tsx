import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";

export function ActivityEntry({
  actor,
  action,
  target,
  timestamp,
  category,
  tone = "neutral",
}: {
  actor: string;
  action: string;
  target?: string;
  timestamp: string;
  category?: string;
  tone?: "neutral" | "accent" | "success" | "warning" | "danger" | "info";
}) {
  return (
    <div className="flex items-start gap-3 py-3 text-xs">
      <Avatar name={actor} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="text-[var(--nbos-ink-primary)]">
          <span className="font-semibold">{actor}</span>{" "}
          <span className="text-[var(--nbos-ink-secondary)]">{action}</span>{" "}
          {target && <span className="nbos-mono font-medium">{target}</span>}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {category && <Badge tone={tone}>{category}</Badge>}
          <time className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {timestamp}
          </time>
        </div>
      </div>
    </div>
  );
}
