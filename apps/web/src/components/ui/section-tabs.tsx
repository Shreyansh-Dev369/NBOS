"use client";

import { useRef, type KeyboardEvent } from "react";

export interface TabOption<T extends string = string> {
  code: T;
  label: string;
  count?: number;
}

export function SectionTabs<T extends string = string>({
  tabs,
  value,
  onChange,
  variant = "pill",
  ariaLabel = "Section views",
}: {
  tabs: readonly TabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  variant?: "pill" | "underline";
  ariaLabel?: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (tabs.length === 0) return;
    let targetIdx: number | null = null;
    if (e.key === "ArrowRight") targetIdx = (idx + 1) % tabs.length;
    else if (e.key === "ArrowLeft") targetIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") targetIdx = 0;
    else if (e.key === "End") targetIdx = tabs.length - 1;
    if (targetIdx === null) return;

    e.preventDefault();
    const targetTab = tabs[targetIdx];
    if (!targetTab) return;
    onChange(targetTab.code);
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[targetIdx]?.focus();
  };

  if (variant === "underline") {
    return (
      <div
        ref={listRef}
        role="tablist"
        aria-label={ariaLabel}
        className="flex max-w-full flex-wrap gap-5 border-b border-[var(--nbos-border-subtle)]"
      >
        {tabs.map((tab, idx) => {
          const active = tab.code === value;
          return (
            <button
              key={tab.code}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(tab.code)}
              onKeyDown={(e) => onKeyDown(e, idx)}
              className={`nbos-focusable -mb-px inline-flex items-center gap-1.5 border-b-2 pb-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? "border-[var(--nbos-accent)] text-[var(--nbos-ink-primary)]"
                  : "border-transparent text-[var(--nbos-ink-muted)] hover:text-[var(--nbos-ink-primary)]"
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === "number" && (
                <span className="nbos-mono rounded bg-[var(--nbos-surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--nbos-ink-muted)]">
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      className="flex max-w-full flex-wrap gap-1 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-1"
    >
      {tabs.map((tab, idx) => {
        const active = tab.code === value;
        return (
          <button
            key={tab.code}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.code)}
            onKeyDown={(e) => onKeyDown(e, idx)}
            className={`nbos-focusable inline-flex items-center gap-1.5 rounded-[var(--nbos-radius-sm)] px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              active
                ? "bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-primary)] shadow-[0_1px_2px_rgba(17,19,24,0.06)]"
                : "text-[var(--nbos-ink-secondary)] hover:text-[var(--nbos-ink-primary)]"
            }`}
          >
            <span>{tab.label}</span>
            {typeof tab.count === "number" && (
              <span
                className={`nbos-mono rounded px-1.5 py-0.2 text-[10px] ${
                  active
                    ? "bg-[var(--nbos-accent-tint)] text-[var(--nbos-accent)]"
                    : "bg-[var(--nbos-surface-1)]/70 text-[var(--nbos-ink-muted)]"
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
