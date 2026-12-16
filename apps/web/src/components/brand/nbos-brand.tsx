export type BrandTone = "brand" | "mono";
export type BrandMarkVariant = "glyph" | "badge";

export interface BrandAssetSpec {
  id: string;
  label: string;
  path: string;
  surface: "light" | "dark" | "any";
  description: string;
}

export const BRAND_ASSETS: readonly BrandAssetSpec[] = [
  {
    id: "horizontal-light",
    label: "Primary Horizontal (Light)",
    path: "/brand/nbos-logo-horizontal-light.svg",
    surface: "light",
    description: "Default marketing header, documents, and light canvas lockup.",
  },
  {
    id: "horizontal-dark",
    label: "Primary Horizontal (Dark)",
    path: "/brand/nbos-logo-horizontal-dark.svg",
    surface: "dark",
    description: "Dark obsidian chrome, dark mode drawers, and spotlight panels.",
  },
  {
    id: "mark-light",
    label: "Symbol Mark (Light)",
    path: "/brand/nbos-mark-light.svg",
    surface: "light",
    description: "Square container icon mark for light product contexts.",
  },
  {
    id: "mark-dark",
    label: "Symbol Mark (Dark)",
    path: "/brand/nbos-mark-dark.svg",
    surface: "dark",
    description: "Warm-ivory keystone badge for dark obsidian application rails.",
  },
  {
    id: "mark-mono",
    label: "Monochrome Mark",
    path: "/brand/nbos-mark-mono.svg",
    surface: "any",
    description: "Single-ink outline monogram for PDF invoices and print exports.",
  },
  {
    id: "logo-mono",
    label: "Monochrome Lockup",
    path: "/brand/nbos-logo-mono.svg",
    surface: "any",
    description: "Single-ink horizontal lockup for formal printed records.",
  },
  {
    id: "badge-compact",
    label: "Compact Sidebar Badge",
    path: "/brand/nbos-badge-compact.svg",
    surface: "dark",
    description: "Collapsed rail and compact workspace switcher monogram.",
  },
] as const;

/**
 * Geometric NBOS Architectural Keystone N mark.
 * Built on a strict 32x32 architectural grid pairing two structural vertical
 * pillars, a 45-degree keystone girder, and an upper-right operational node.
 */
export function NbosMark({
  size = 24,
  variant = "glyph",
  tone = "brand",
  surface = "light",
  className = "",
}: {
  size?: number;
  variant?: BrandMarkVariant;
  tone?: BrandTone;
  surface?: "light" | "dark";
  className?: string;
}) {
  if (variant === "badge") {
    const isDarkSurface = surface === "dark";
    const bg =
      tone === "mono"
        ? "none"
        : isDarkSurface
          ? "#F3EFE6"
          : "#111318";
    const fg =
      tone === "mono"
        ? "currentColor"
        : isDarkSurface
          ? "#121317"
          : "#F8F7F4";
    const nodeFill =
      tone === "mono"
        ? "currentColor"
        : isDarkSurface
          ? "#1D4ED8"
          : "#2563EB";

    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        {tone === "mono" ? (
          <rect
            x="1"
            y="1"
            width="30"
            height="30"
            rx="7"
            stroke="currentColor"
            strokeWidth="2"
          />
        ) : (
          <rect width="32" height="32" rx="7.5" fill={bg} />
        )}
        <rect x="7.5" y="7.5" width="4" height="17" rx="0.8" fill={fg} />
        <rect x="20.5" y="13.8" width="4" height="10.7" rx="0.8" fill={fg} />
        <polygon points="7.5,7.5 11.5,7.5 24.5,24.5 20.5,24.5" fill={fg} />
        <rect
          x="20.3"
          y="7.5"
          width="4.2"
          height="4.2"
          rx="1.1"
          fill={nodeFill}
          opacity={tone === "mono" ? 0.65 : 1}
        />
      </svg>
    );
  }

  const nodeColor =
    tone === "mono"
      ? "currentColor"
      : surface === "dark"
        ? "var(--nbos-accent-muted, #60A5FA)"
        : "var(--nbos-accent, #2563EB)";

  return (
    <svg
      width={size}
      height={size}
      viewBox="5 5 22 22"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="7.5" y="7.5" width="4" height="17" rx="0.8" fill="currentColor" />
      <rect x="20.5" y="13.8" width="4" height="10.7" rx="0.8" fill="currentColor" />
      <polygon points="7.5,7.5 11.5,7.5 24.5,24.5 20.5,24.5" fill="currentColor" />
      <rect
        x="20.3"
        y="7.5"
        width="4.2"
        height="4.2"
        rx="1.1"
        fill={nodeColor}
        opacity={tone === "mono" ? 0.65 : 1}
      />
    </svg>
  );
}

/**
 * Compact square architectural badge for application sidebar headers and collapsed rails.
 */
export function BrandBadge({
  size = 36,
  inverted = true,
  className = "",
}: {
  size?: number;
  inverted?: boolean;
  className?: string;
}) {
  return (
    <span
      style={{ width: size, height: size }}
      className={`inline-flex shrink-0 items-center justify-center rounded-[10px] ${
        inverted
          ? "bg-[var(--nbos-shell-badge-bg)] text-[var(--nbos-shell-badge-ink)]"
          : "bg-[var(--nbos-ink-primary)] text-[var(--nbos-surface-1)]"
      } ${className}`}
    >
      <NbosMark
        size={Math.round(size * 0.62)}
        tone="brand"
        surface={inverted ? "light" : "dark"}
      />
    </span>
  );
}

/**
 * Primary NBOS brand wordmark lockup supporting theme-adaptive, fixed light,
 * fixed dark, and monochrome variants.
 */
export function NbosWordmark({
  size = 26,
  inverted = false,
  surface = "auto",
  showSubtitle = false,
  subtitle = "Narayana Business OS",
  tone = "brand",
  compact = false,
}: {
  size?: number;
  inverted?: boolean;
  surface?: "auto" | "light" | "dark";
  showSubtitle?: boolean;
  subtitle?: string;
  tone?: BrandTone;
  compact?: boolean;
}) {
  const badgeDimension = Math.max(24, size + 6);
  const resolvedSurface =
    surface !== "auto" ? surface : inverted ? "dark" : "auto";

  const badgeContainerClass =
    resolvedSurface === "dark"
      ? "bg-[#F3EFE6] text-[#121317]"
      : resolvedSurface === "light"
        ? "bg-[#111318] text-[#F8F7F4]"
        : "bg-[var(--nbos-ink-primary)] text-[var(--nbos-surface-1)]";

  const titleColorClass =
    tone === "mono"
      ? "text-current"
      : resolvedSurface === "dark"
        ? "text-[#F4F2EC]"
        : resolvedSurface === "light"
          ? "text-[#111318]"
          : "text-[var(--nbos-ink-primary)]";

  const subtitleColorClass =
    tone === "mono"
      ? "opacity-75"
      : resolvedSurface === "dark"
        ? "text-[#989CA8]"
        : resolvedSurface === "light"
          ? "text-[#656B78]"
          : "text-[var(--nbos-ink-muted)]";

  return (
    <div className="inline-flex items-center gap-2.5">
      {tone === "mono" ? (
        <NbosMark
          size={badgeDimension}
          variant="badge"
          tone="mono"
          surface={resolvedSurface === "dark" ? "dark" : "light"}
        />
      ) : (
        <span
          style={{ width: badgeDimension, height: badgeDimension }}
          className={`inline-flex shrink-0 items-center justify-center rounded-[8px] ${badgeContainerClass}`}
        >
          <NbosMark
            size={Math.max(16, badgeDimension - 10)}
            tone="brand"
            surface={resolvedSurface === "dark" ? "light" : "dark"}
          />
        </span>
      )}
      {!compact && (
        <div className="flex flex-col leading-none">
          <span
            className={`text-[15px] font-extrabold tracking-[-0.03em] ${titleColorClass}`}
          >
            NBOS
          </span>
          {showSubtitle && (
            <span
              className={`mt-0.5 text-[10px] font-medium tracking-[0.02em] ${subtitleColorClass}`}
            >
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
