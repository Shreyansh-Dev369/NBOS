export function Divider({
  orientation = "horizontal",
  label,
  className = "",
}: {
  orientation?: "horizontal" | "vertical";
  label?: string;
  className?: string;
}) {
  if (orientation === "vertical") {
    return (
      <span
        role="separator"
        aria-orientation="vertical"
        className={`inline-block h-4 w-px shrink-0 bg-[var(--nbos-divider)] ${className}`}
      />
    );
  }

  if (label) {
    return (
      <div
        role="separator"
        className={`flex items-center gap-3 ${className}`}
      >
        <div className="h-px flex-1 bg-[var(--nbos-divider)]" />
        <span className="nbos-label shrink-0">{label}</span>
        <div className="h-px flex-1 bg-[var(--nbos-divider)]" />
      </div>
    );
  }

  return (
    <hr
      className={`my-0 h-px w-full border-0 bg-[var(--nbos-divider)] ${className}`}
    />
  );
}
