import type { ReactNode } from "react";
import { AlertCircle, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";

export function LoadingState({ label = "Loading workspace data..." }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center gap-3 border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-10 text-center"
    >
      <span
        aria-hidden="true"
        className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--nbos-accent)] border-t-transparent"
      />
      <p className="text-sm text-[var(--nbos-ink-secondary)]">{label}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 border border-dashed border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-10 text-center">
      <Inbox className="h-5 w-5 text-[var(--nbos-ink-muted)]" aria-hidden="true" />
      <div className="max-w-md space-y-1">
        <p className="text-sm font-medium text-[var(--nbos-ink-primary)]">{title}</p>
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
      className="flex flex-col items-start justify-between gap-4 border border-[var(--nbos-danger)] bg-[var(--nbos-danger-tint)] p-5 sm:flex-row sm:items-center"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--nbos-danger)]" />
        <div className="space-y-0.5">
          <p className="text-sm font-medium text-[var(--nbos-danger)]">{title}</p>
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
