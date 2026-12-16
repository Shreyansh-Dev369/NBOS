import Link from "next/link";
import type { ReactNode } from "react";

export type CardTint = "ice" | "sage" | "sand" | "slate" | "neutral";

const TINT_STYLES: Record<CardTint, string> = {
  ice: "bg-[var(--nbos-tint-ice)] border-[var(--nbos-tint-ice-border)]",
  sage: "bg-[var(--nbos-tint-sage)] border-[var(--nbos-tint-sage-border)]",
  sand: "bg-[var(--nbos-tint-sand)] border-[var(--nbos-tint-sand-border)]",
  slate: "bg-[var(--nbos-tint-slate)] border-[var(--nbos-tint-slate-border)]",
  neutral: "bg-[var(--nbos-surface-1)] border-[var(--nbos-border-subtle)]",
};

export function TintedMetricCard({
  label,
  value,
  sublabel,
  meta,
  icon,
  tint = "neutral",
  href,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  meta?: string;
  icon?: ReactNode;
  tint?: CardTint;
  href?: string;
}) {
  const inner = (
    <div
      className={`flex h-full flex-col justify-between rounded-[var(--nbos-radius-lg)] border p-4 transition-colors ${TINT_STYLES[tint]} ${
        href ? "hover:border-[var(--nbos-border-strong)]" : ""
      }`}
    >
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
          {label}
        </p>
        <p className="nbos-num mt-1.5 text-xl font-bold tracking-[-0.02em] text-[var(--nbos-ink-primary)]">
          {value}
        </p>
        {sublabel && (
          <p className="mt-0.5 text-xs text-[var(--nbos-ink-secondary)]">
            {sublabel}
          </p>
        )}
      </div>
      {(icon || meta) && (
        <div className="mt-4 flex items-center justify-between gap-2 pt-2">
          {icon ? (
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-primary)] shadow-[0_1px_2px_rgba(17,19,24,0.06)]">
              {icon}
            </span>
          ) : (
            <span />
          )}
          {meta && (
            <span className="nbos-mono text-[11px] font-medium text-[var(--nbos-ink-secondary)]">
              {meta}
            </span>
          )}
        </div>
      )}
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="nbos-focusable block rounded-[var(--nbos-radius-lg)]">
        {inner}
      </Link>
    );
  }
  return inner;
}

export interface StripMetric {
  label: string;
  value: string | number;
  tone?: "default" | "accent" | "success" | "warning" | "danger";
  hint?: string;
}

const VALUE_TONES: Record<NonNullable<StripMetric["tone"]>, string> = {
  default: "text-[var(--nbos-ink-primary)]",
  accent: "text-[var(--nbos-accent)]",
  success: "text-[var(--nbos-success)]",
  warning: "text-[var(--nbos-warning)]",
  danger: "text-[var(--nbos-danger)]",
};

export function MetricStrip({
  items,
  columnsClass = "sm:grid-cols-4",
}: {
  items: StripMetric[];
  columnsClass?: string;
}) {
  return (
    <section
      className={`grid divide-y divide-[var(--nbos-border-subtle)] overflow-hidden rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] shadow-[var(--nbos-shadow-card)] ${columnsClass} sm:divide-x sm:divide-y-0`}
    >
      {items.map((item) => (
        <div key={item.label} className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
            {item.label}
          </p>
          <p
            className={`nbos-num mt-1.5 text-lg font-bold tracking-[-0.02em] ${
              VALUE_TONES[item.tone ?? "default"]
            }`}
          >
            {item.value}
          </p>
          {item.hint && (
            <p className="mt-0.5 text-[11px] text-[var(--nbos-ink-muted)]">
              {item.hint}
            </p>
          )}
        </div>
      ))}
    </section>
  );
}
