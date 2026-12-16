export function Skeleton({
  className = "h-4 w-full",
  rounded = "sm",
}: {
  className?: string;
  rounded?: "xs" | "sm" | "md" | "lg" | "full";
}) {
  const radiusClass =
    rounded === "full"
      ? "rounded-full"
      : rounded === "lg"
        ? "rounded-[var(--nbos-radius-lg)]"
        : rounded === "md"
          ? "rounded-[var(--nbos-radius-md)]"
          : rounded === "xs"
            ? "rounded-[var(--nbos-radius-xs)]"
            : "rounded-[var(--nbos-radius-sm)]";

  return (
    <div
      aria-hidden="true"
      className={`nbos-skeleton-pulse ${radiusClass} ${className}`}
    />
  );
}

export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <div
      aria-hidden="true"
      className="space-y-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-5"
    >
      <Skeleton className="h-3.5 w-1/3" />
      <Skeleton className="h-7 w-1/2" />
      <div className="space-y-2 pt-1">
        {Array.from({ length: lines }).map((_, idx) => (
          <Skeleton
            key={idx}
            className={`h-3 ${idx === lines - 1 ? "w-2/3" : "w-full"}`}
          />
        ))}
      </div>
    </div>
  );
}
