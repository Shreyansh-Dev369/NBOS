"use client";

import { useId, useState, type ReactNode } from "react";

export function Tooltip({
  content,
  side = "top",
  children,
}: {
  content: string;
  side?: "top" | "bottom";
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();

  return (
    <span
      className="relative inline-flex"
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
          className={`pointer-events-none absolute left-1/2 z-[var(--nbos-z-tooltip)] -translate-x-1/2 whitespace-nowrap rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-shell-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--nbos-shell-ink)] shadow-[var(--nbos-shadow-popover)] ${
            side === "top" ? "bottom-full mb-1.5" : "top-full mt-1.5"
          }`}
        >
          {content}
        </span>
      )}
    </span>
  );
}
