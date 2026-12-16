import NextLink, { type LinkProps } from "next/link";
import type { ReactNode } from "react";

type AppLinkTone = "accent" | "primary" | "muted";

const TONE_MAP: Record<AppLinkTone, string> = {
  accent: "text-[var(--nbos-accent)] hover:underline",
  primary:
    "text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline",
  muted:
    "text-[var(--nbos-ink-secondary)] hover:text-[var(--nbos-ink-primary)] hover:underline",
};

export function AppLink({
  tone = "accent",
  className = "",
  children,
  ...rest
}: LinkProps & {
  tone?: AppLinkTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <NextLink
      className={`nbos-focusable inline-flex items-center gap-1 rounded-[var(--nbos-radius-xs)] font-semibold transition-colors ${TONE_MAP[tone]} ${className}`}
      {...rest}
    >
      {children}
    </NextLink>
  );
}
