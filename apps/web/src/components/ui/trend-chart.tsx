"use client";

import { useState } from "react";

export interface TrendPoint {
  label: string;
  value: number;
  secondaryValue?: number;
  displayValue?: string;
  secondaryDisplay?: string;
}

export function AreaTrendChart({
  points,
  height = 148,
  emptyLabel = "No time-series ledger records available for this window.",
  primaryLabel = "Value",
  secondaryLabel,
}: {
  points: TrendPoint[];
  height?: number;
  emptyLabel?: string;
  primaryLabel?: string;
  secondaryLabel?: string;
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex flex-col items-center justify-center rounded-[var(--nbos-radius-sm)] border border-dashed border-[var(--nbos-border-strong)]/60 bg-[var(--nbos-surface-1)]/50 px-4 text-center"
      >
        <p className="text-xs font-medium text-[var(--nbos-ink-muted)]">
          {emptyLabel}
        </p>
      </div>
    );
  }

  const width = 520;
  const padX = 16;
  const padTop = 18;
  const padBottom = 26;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const allValues = points.flatMap((p) =>
    typeof p.secondaryValue === "number"
      ? [p.value, p.secondaryValue]
      : [p.value]
  );
  const maxVal = Math.max(1, ...allValues);

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? padX + plotW / 2
        : padX + (idx / (points.length - 1)) * plotW;
    const y = padTop + plotH - (p.value / maxVal) * plotH;
    const y2 =
      typeof p.secondaryValue === "number"
        ? padTop + plotH - (p.secondaryValue / maxVal) * plotH
        : null;
    return { x, y, y2, point: p };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");

  const first = coords[0];
  const last = coords[coords.length - 1];
  const areaPath =
    first && last && coords.length > 1
      ? `${linePath} L${last.x.toFixed(1)},${(padTop + plotH).toFixed(1)} L${first.x.toFixed(1)},${(padTop + plotH).toFixed(1)} Z`
      : "";

  const secondaryPath =
    secondaryLabel && coords.every((c) => c.y2 !== null)
      ? coords
          .map(
            (c, idx) =>
              `${idx === 0 ? "M" : "L"}${c.x.toFixed(1)},${(c.y2 ?? 0).toFixed(1)}`
          )
          .join(" ")
      : "";

  const resolvedIndex =
    activeIndex !== null && activeIndex < coords.length
      ? activeIndex
      : coords.length - 1;
  const active = coords[resolvedIndex];

  return (
    <div className="relative max-w-full select-none overflow-x-clip">
      {/* Active floating inspection pill */}
      {active && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-2xl bg-[var(--nbos-shell-bg)] px-3 py-1 text-[11px] font-semibold text-[var(--nbos-shell-ink)] sm:rounded-full">
            <span className="nbos-mono text-[var(--nbos-accent-muted)]">
              {active.point.label}
            </span>
            <span>·</span>
            <span className="nbos-mono">
              {primaryLabel}: {active.point.displayValue ?? active.point.value}
            </span>
            {secondaryLabel &&
              typeof active.point.secondaryValue === "number" && (
                <>
                  <span>·</span>
                  <span className="nbos-mono text-[var(--nbos-shell-muted)]">
                    {secondaryLabel}:{" "}
                    {active.point.secondaryDisplay ?? active.point.secondaryValue}
                  </span>
                </>
              )}
          </div>
          <span className="text-[11px] text-[var(--nbos-ink-muted)]">
            Hover or tab points to inspect
          </span>
        </div>
      )}

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        role="img"
        aria-label={`${primaryLabel} trend chart`}
      >
        <defs>
          <linearGradient id="nbos-area-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--nbos-accent)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--nbos-accent)" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal baseline guides */}
        {[0, 0.5, 1].map((step) => {
          const y = padTop + plotH * step;
          return (
            <line
              key={step}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="var(--nbos-border-strong)"
              strokeOpacity="0.35"
              strokeDasharray={step === 1 ? undefined : "3 3"}
              strokeWidth="1"
            />
          );
        })}

        {areaPath && <path d={areaPath} fill="url(#nbos-area-fill)" />}

        {secondaryPath && (
          <path
            d={secondaryPath}
            fill="none"
            stroke="var(--nbos-warning)"
            strokeWidth="1.75"
            strokeDasharray="4 3"
          />
        )}

        {coords.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke="var(--nbos-accent)"
            strokeWidth="2.25"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Active vertical guide */}
        {active && (
          <line
            x1={active.x}
            x2={active.x}
            y1={padTop}
            y2={padTop + plotH}
            stroke="var(--nbos-accent)"
            strokeOpacity="0.35"
            strokeDasharray="2 3"
            strokeWidth="1"
          />
        )}

        {/* Interactive nodes & x-axis labels */}
        {coords.map((c, idx) => {
          const isSelected = idx === resolvedIndex;
          const showLabel =
            coords.length <= 8 ||
            idx === 0 ||
            idx === coords.length - 1 ||
            idx % Math.ceil(coords.length / 6) === 0;
          return (
            <g key={c.point.label}>
              {showLabel && (
                <text
                  x={c.x}
                  y={height - 6}
                  textAnchor={
                    coords.length === 1
                      ? "middle"
                      : idx === 0
                        ? "start"
                        : idx === coords.length - 1
                          ? "end"
                          : "middle"
                  }
                  className="fill-[var(--nbos-ink-muted)] text-[10px]"
                  style={{ fontFamily: "var(--nbos-font-mono)" }}
                >
                  {c.point.label}
                </text>
              )}
              <circle
                cx={c.x}
                cy={c.y}
                r={isSelected ? 5 : 3.2}
                fill={
                  isSelected ? "var(--nbos-accent)" : "var(--nbos-surface-1)"
                }
                stroke="var(--nbos-accent)"
                strokeWidth="2"
              />
              <circle
                cx={c.x}
                cy={c.y}
                r={14}
                fill="transparent"
                tabIndex={0}
                role="button"
                aria-label={`${c.point.label}: ${c.point.displayValue ?? c.point.value}`}
                className="cursor-pointer outline-none"
                onMouseEnter={() => setActiveIndex(idx)}
                onFocus={() => setActiveIndex(idx)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
