import type { ReactNode } from "react";
import { AlertCircle, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

export function LoadingState({
  label = "Loading workspace data...",
}: {
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center gap-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-10 text-center"
    >
      <Spinner size="md" label={label} className="text-[var(--nbos-accent)]" />
      <p className="text-sm font-medium text-[var(--nbos-ink-secondary)]">
        {label}
      </p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-[var(--nbos-radius-md)] border border-dashed border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-10 text-center">
      <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--nbos-surface-2)] text-[var(--nbos-ink-muted)]">
        {icon ?? <Inbox className="h-5 w-5" aria-hidden="true" />}
      </span>
      <div className="max-w-md space-y-1">
        <p className="text-sm font-semibold text-[var(--nbos-ink-primary)]">
          {title}
        </p>
        <p className="text-xs leading-relaxed text-[var(--nbos-ink-muted)]">
          {description}
        </p>
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = "Unable to load data",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start justify-between gap-4 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-danger-border)] bg-[var(--nbos-danger-tint)] p-4 sm:flex-row sm:items-center"
    >
      <div className="flex items-start gap-3">
        <AlertCircle
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--nbos-danger)]"
        />
        <div className="space-y-0.5">
          <p className="text-sm font-semibold text-[var(--nbos-danger)]">
            {title}
          </p>
          <p className="text-xs text-[var(--nbos-ink-primary)]">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
