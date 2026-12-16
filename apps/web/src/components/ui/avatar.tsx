type AvatarSize = "xs" | "sm" | "md" | "lg";
type AvatarStatus = "online" | "busy" | "away" | "offline";

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: "h-6 w-6 text-[10px]",
  sm: "h-7 w-7 text-[11px]",
  md: "h-9 w-9 text-xs",
  lg: "h-11 w-11 text-sm",
};

const STATUS_DOT: Record<AvatarStatus, string> = {
  online: "bg-[var(--nbos-success)]",
  busy: "bg-[var(--nbos-danger)]",
  away: "bg-[var(--nbos-warning)]",
  offline: "bg-[var(--nbos-ink-muted)]",
};

function computeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (!first || !last) return "NB";
  if (parts.length === 1) return first.slice(0, 2).toUpperCase();
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

export function Avatar({
  name,
  src,
  size = "md",
  status,
  inverted = false,
  className = "",
}: {
  name: string;
  src?: string | null;
  size?: AvatarSize;
  status?: AvatarStatus;
  inverted?: boolean;
  className?: string;
}) {
  const initials = computeInitials(name);

  return (
    <span
      role="img"
      aria-label={name}
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full font-bold tracking-[0.02em] ${
        inverted
          ? "bg-[var(--nbos-shell-badge-bg)] text-[var(--nbos-shell-badge-ink)]"
          : "bg-[var(--nbos-shell-bg)] text-[var(--nbos-shell-ink)]"
      } ${SIZE_CLASSES[size]} ${className}`}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={name}
          className="h-full w-full rounded-full object-cover"
        />
      ) : (
        <span>{initials}</span>
      )}
      {status && (
        <span
          aria-hidden="true"
          className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--nbos-surface-1)] ${STATUS_DOT[status]}`}
        />
      )}
    </span>
  );
}
