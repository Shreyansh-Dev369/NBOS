import Link from "next/link";
import type { ReactNode } from "react";
import { Bot, FileText, ShieldAlert, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export function AiMessageContainer({
  role,
  timestamp,
  statusLabel,
  children,
  citations,
}: {
  role: "user" | "assistant" | "system";
  timestamp?: string;
  statusLabel?: string;
  children: ReactNode;
  citations?: ReactNode;
}) {
  const isUser = role === "user";
  const isSystem = role === "system";

  return (
    <article
      className={`rounded-[var(--nbos-radius-md)] border p-4 text-sm ${
        isUser
          ? "border-[var(--nbos-tint-ice-border)] bg-[var(--nbos-tint-ice)]"
          : isSystem
            ? "border-[var(--nbos-warning-border)] bg-[var(--nbos-warning-tint)]"
            : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] shadow-[var(--nbos-shadow-xs)]"
      }`}
    >
      <header className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 font-bold text-[var(--nbos-ink-primary)]">
          {isUser ? (
            <User className="h-3.5 w-3.5 text-[var(--nbos-accent)]" aria-hidden="true" />
          ) : isSystem ? (
            <ShieldAlert className="h-3.5 w-3.5 text-[var(--nbos-warning)]" aria-hidden="true" />
          ) : (
            <Bot className="h-3.5 w-3.5 text-[var(--nbos-accent)]" aria-hidden="true" />
          )}
          <span>
            {isUser ? "Operator" : isSystem ? "Governance Notice" : "NBOS Assistant"}
          </span>
          {statusLabel && <Badge tone="accent">{statusLabel}</Badge>}
        </div>
        {timestamp && (
          <time className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {timestamp}
          </time>
        )}
      </header>

      <div className="leading-relaxed text-[var(--nbos-ink-primary)]">
        {children}
      </div>

      {citations && (
        <footer className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--nbos-divider)] pt-2.5">
          {citations}
        </footer>
      )}
    </article>
  );
}

export function SourceCitation({
  title,
  href,
  referenceCode,
  excerpt,
}: {
  title: string;
  href?: string;
  referenceCode?: string;
  excerpt?: string;
}) {
  const inner = (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] px-2.5 py-1 text-[11px] font-medium text-[var(--nbos-ink-secondary)] transition-colors hover:border-[var(--nbos-border-strong)] hover:text-[var(--nbos-ink-primary)]">
      <FileText className="h-3 w-3 shrink-0 text-[var(--nbos-accent)]" aria-hidden="true" />
      <span className="truncate font-semibold">{title}</span>
      {referenceCode && (
        <span className="nbos-mono shrink-0 text-[10px] text-[var(--nbos-ink-muted)]">
          {referenceCode}
        </span>
      )}
    </span>
  );

  if (href) {
    return (
      <Link href={href} title={excerpt} className="nbos-focusable rounded-[var(--nbos-radius-sm)]">
        {inner}
      </Link>
    );
  }
  return <span title={excerpt}>{inner}</span>;
}

export type ActionProposalState =
  | "pending"
  | "approved_executed"
  | "rejected"
  | "expired"
  | "failed";

const APPROVAL_TONE: Record<
  ActionProposalState,
  { label: string; tone: "warning" | "success" | "neutral" | "danger" }
> = {
  pending: { label: "Awaiting Approval", tone: "warning" },
  approved_executed: { label: "Approved & Executed", tone: "success" },
  rejected: { label: "Rejected", tone: "neutral" },
  expired: { label: "Expired", tone: "neutral" },
  failed: { label: "Execution Failed", tone: "danger" },
};

export function ApprovalStatus({ state }: { state: ActionProposalState }) {
  const cfg = APPROVAL_TONE[state];
  return <Badge tone={cfg.tone}>{cfg.label}</Badge>;
}
