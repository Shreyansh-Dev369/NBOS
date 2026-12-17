"use client";

import { useId, useState, type ReactNode } from "react";

export function Tooltip({
  content,
  side = "top",
  className = "",
  children,
}: {
  content: string;
  side?: "top" | "bottom" | "right";
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();

  const positionClass =
    side === "right"
      ? "left-full top-1/2 ml-2 -translate-y-1/2"
      : side === "bottom"
        ? "left-1/2 top-full mt-1.5 -translate-x-1/2"
        : "left-1/2 bottom-full mb-1.5 -translate-x-1/2";

  return (
    <span
      className={`relative inline-flex ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocusCapture={() => setOpen(true)}
      onBlurCapture={() => setOpen(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
      aria-describedby={open ? id : undefined}
    >
      {children}
      {open && (
        <span
          id={id}
          role="tooltip"
          className={`pointer-events-none absolute z-[var(--nbos-z-tooltip)] whitespace-nowrap rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--nbos-shell-ink)] shadow-[var(--nbos-shadow-popover)] ${positionClass}`}
        >
          {content}
        </span>
      )}
    </span>
  );
}
