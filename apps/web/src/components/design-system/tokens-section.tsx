"use client";

import {
  BRAND_ASSETS,
  BrandBadge,
  NbosMark,
  NbosWordmark,
} from "@/components/brand";
import { Badge, Divider, PagePanel } from "@/components/ui";

const TOKEN_GROUPS = [
  {
    group: "Canvases & Surfaces",
    items: [
      { token: "--nbos-bg-canvas", role: "Primary page canvas", lightHex: "#F8F7F4", darkHex: "#0B0C0F" },
      { token: "--nbos-surface-1", role: "Elevated panel / card", lightHex: "#FFFFFF", darkHex: "#14161B" },
      { token: "--nbos-surface-2", role: "Tab rails / table header", lightHex: "#F1EFE9", darkHex: "#1B1E25" },
      { token: "--nbos-shell-bg", role: "Obsidian OS rail & spotlight", lightHex: "#121317", darkHex: "#08090B" },
    ],
  },
  {
    group: "Ink & Hierarchy",
    items: [
      { token: "--nbos-ink-primary", role: "Primary headings & values", lightHex: "#111318", darkHex: "#F2F1EC" },
      { token: "--nbos-ink-secondary", role: "Body copy & labels", lightHex: "#464B56", darkHex: "#C1C5CF" },
      { token: "--nbos-ink-muted", role: "Metadata & captions", lightHex: "#656B78", darkHex: "#9197A5" },
      { token: "--nbos-border-subtle", role: "Hairline panel borders", lightHex: "#E5E2DA", darkHex: "#252831" },
    ],
  },
  {
    group: "Accents & Semantic Status",
    items: [
      { token: "--nbos-accent", role: "Primary action & focus cobalt", lightHex: "#1D4ED8", darkHex: "#60A5FA" },
      { token: "--nbos-info", role: "Informational state", lightHex: "#1D4ED8", darkHex: "#60A5FA" },
      { token: "--nbos-success", role: "Connected / won / paid", lightHex: "#166534", darkHex: "#4ADE80" },
      { token: "--nbos-warning", role: "Pending / unconfigured / overdue", lightHex: "#92570A", darkHex: "#F5B95B" },
      { token: "--nbos-danger", role: "Destructive / rejected / failed", lightHex: "#B42318", darkHex: "#F87171" },
    ],
  },
  {
    group: "Curated Dashboard Tints",
    items: [
      { token: "--nbos-tint-ice", role: "Primary finance & analytics panel", lightHex: "#EEF4FB", darkHex: "#162032" },
      { token: "--nbos-tint-sage", role: "Delivery & completion metric", lightHex: "#EDF5F0", darkHex: "#14241C" },
      { token: "--nbos-tint-sand", role: "Attention & task queue metric", lightHex: "#F7F3E8", darkHex: "#231E14" },
      { token: "--nbos-tint-slate", role: "Pipeline & secondary slate tint", lightHex: "#EFF1F6", darkHex: "#191D27" },
    ],
  },
];

const SPACING_RULER = [
  { token: "--nbos-space-1", px: "4px", widthClass: "w-1" },
  { token: "--nbos-space-2", px: "8px", widthClass: "w-2" },
  { token: "--nbos-space-3", px: "12px", widthClass: "w-3" },
  { token: "--nbos-space-4", px: "16px", widthClass: "w-4" },
  { token: "--nbos-space-6", px: "24px", widthClass: "w-6" },
  { token: "--nbos-space-8", px: "32px", widthClass: "w-8" },
  { token: "--nbos-space-12", px: "48px", widthClass: "w-12" },
  { token: "--nbos-space-16", px: "64px", widthClass: "w-16" },
];

export function BrandAndTokensSection({ activeTheme }: { activeTheme: "light" | "dark" }) {
  return (
    <div className="space-y-6">
      {/* 1. Brand Identity Lockups & SVG Asset Registry */}
      <PagePanel
        title="1. Brand Identity & Logo Variations"
        subtitle="Architectural Keystone N geometric monogram and wordmark lockups backed by checked-in SVG assets in /brand/."
      >
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
            <div className="space-y-3 rounded-[var(--nbos-radius-md)] border border-[#E5E2DA] bg-[#F8F7F4] p-5 text-[#111318]">
              <p className="nbos-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[#656B78]">
                Light Surface Primary
              </p>
              <NbosWordmark size={28} surface="light" showSubtitle />
              <div className="flex items-center gap-4 pt-2">
                <NbosMark size={32} variant="badge" tone="brand" surface="light" />
                <NbosMark size={32} variant="badge" tone="mono" surface="light" />
              </div>
            </div>

            <div className="space-y-3 rounded-[var(--nbos-radius-md)] border border-[#272A33] bg-[#121317] p-5 text-[#F4F2EC]">
              <p className="nbos-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[#989CA8]">
                Obsidian Shell Inverted
              </p>
              <NbosWordmark size={28} inverted showSubtitle />
              <div className="flex items-center gap-4 pt-2">
                <BrandBadge size={36} inverted />
                <NbosMark size={32} variant="badge" tone="brand" surface="dark" />
                <NbosMark size={32} variant="badge" tone="mono" surface="dark" />
              </div>
            </div>
          </div>

          <div className="space-y-2 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/50 p-4 lg:col-span-5">
            <p className="text-xs font-bold text-[var(--nbos-ink-primary)]">
              Checked-In SVG Asset Inventory
            </p>
            <div className="divide-y divide-[var(--nbos-divider)] text-xs">
              {BRAND_ASSETS.map((asset) => (
                <div key={asset.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[var(--nbos-ink-primary)]">
                      {asset.label}
                    </p>
                    <p className="nbos-mono truncate text-[10px] text-[var(--nbos-ink-muted)]">
                      {asset.path}
                    </p>
                  </div>
                  <Badge tone="neutral">{asset.surface}</Badge>
                </div>
              ))}
            </div>
          </div>
        </div>
      </PagePanel>

      {/* 2. Semantic Color Tokens */}
      <PagePanel
        title="2. Semantic Color & Theme Tokens"
        subtitle={`Inspecting active ${activeTheme} theme variables paired with calibrated light/dark hex references.`}
      >
        <div className="grid gap-6 md:grid-cols-2">
          {TOKEN_GROUPS.map((group) => (
            <div key={group.group} className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
                {group.group}
              </h3>
              <div className="divide-y divide-[var(--nbos-divider)] rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/40">
                {group.items.map((item) => (
                  <div
                    key={item.token}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="h-6 w-6 shrink-0 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)]"
                        style={{ backgroundColor: `var(${item.token})` }}
                      />
                      <div className="min-w-0">
                        <p className="nbos-mono truncate font-semibold text-[var(--nbos-ink-primary)]">
                          {item.token}
                        </p>
                        <p className="truncate text-[11px] text-[var(--nbos-ink-muted)]">
                          {item.role}
                        </p>
                      </div>
                    </div>
                    <span className="nbos-mono shrink-0 text-[10px] text-[var(--nbos-ink-muted)]">
                      {activeTheme === "dark" ? item.darkHex : item.lightHex}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </PagePanel>

      {/* 3. Typography & Tabular Hierarchy */}
      <PagePanel
        title="3. Typography Specimen (Manrope + IBM Plex Mono)"
        subtitle="Editorial scale paired with strict tabular lining numerals for multi-currency financial data."
      >
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div>
              <p className="nbos-mono text-[10px] text-[var(--nbos-ink-muted)]">
                .nbos-display-lg · Manrope 800 · -0.03em
              </p>
              <p className="nbos-display-lg mt-1">
                Modern Business Architecture.
              </p>
            </div>
            <Divider />
            <div>
              <p className="nbos-mono text-[10px] text-[var(--nbos-ink-muted)]">
                .nbos-page-title · 26px · Manrope 800
              </p>
              <p className="nbos-page-title mt-1">
                Workspace Financial Reconciliation
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="nbos-mono text-[10px] text-[var(--nbos-ink-muted)]">
                  .nbos-section-title · 20px · Manrope 700
                </p>
                <p className="nbos-section-title mt-1">Quarterly Pipeline</p>
              </div>
              <div>
                <p className="nbos-mono text-[10px] text-[var(--nbos-ink-muted)]">
                  .nbos-label · 11px · Uppercase 600
                </p>
                <p className="nbos-label mt-1">Server-Enforced RBAC Matrix</p>
              </div>
            </div>
            <p className="max-w-[68ch] text-sm leading-relaxed text-[var(--nbos-ink-secondary)]">
              Body copy maintains 14px (<code className="nbos-mono text-xs text-[var(--nbos-ink-primary)]">0.875rem</code>) in dense operational workspaces and 16px (<code className="nbos-mono text-xs text-[var(--nbos-ink-primary)]">1rem</code>) on editorial marketing copy, bounded below 75 characters per line for effortless scanning.
            </p>
          </div>

          <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/50 p-4 lg:col-span-5">
            <p className="nbos-label mb-3">Tabular Numeric Alignment (.nbos-mono)</p>
            <div className="divide-y divide-[var(--nbos-divider)] text-xs">
              {[
                { ref: "INV-0001", label: "Platform License", amount: "USD 14,800.00" },
                { ref: "INV-0002", label: "Implementation Milestone", amount: "USD  6,200.00" },
                { ref: "EXP-0118", label: "Cloud Compute Cluster", amount: "USD  1,240.00" },
                { ref: "NET-OPS", label: "Operating Net Position", amount: "USD 19,760.00" },
              ].map((row) => (
                <div key={row.ref} className="flex items-center justify-between py-2.5">
                  <div>
                    <span className="nbos-mono text-[11px] font-semibold text-[var(--nbos-accent)]">
                      {row.ref}
                    </span>
                    <span className="ml-2 text-[var(--nbos-ink-secondary)]">
                      {row.label}
                    </span>
                  </div>
                  <span className="nbos-mono font-bold text-[var(--nbos-ink-primary)]">
                    {row.amount}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </PagePanel>

      {/* 4. Spacing, Radii & Elevation */}
      <PagePanel
        title="4. Layout Scale, Spacing, Radii & Z-Index"
        subtitle="Strict 4px architectural spacing grid and purpose-mapped corner radii."
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-2.5">
            <p className="nbos-label">Spacing Units</p>
            <div className="space-y-2 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/40 p-4">
              {SPACING_RULER.map((s) => (
                <div key={s.token} className="flex items-center justify-between gap-4 text-xs">
                  <span className="nbos-mono text-[var(--nbos-ink-secondary)]">
                    {s.token}
                  </span>
                  <div className="flex items-center gap-3">
                    <span className={`h-2.5 rounded-[2px] bg-[var(--nbos-accent)] ${s.widthClass}`} />
                    <span className="nbos-mono w-10 text-right text-[var(--nbos-ink-muted)]">
                      {s.px}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="nbos-label">Corner Radii & Elevation Hierarchy</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                { label: "xs (4px)", cls: "rounded-[var(--nbos-radius-xs)]" },
                { label: "sm (6px)", cls: "rounded-[var(--nbos-radius-sm)]" },
                { label: "md (10px)", cls: "rounded-[var(--nbos-radius-md)]" },
                { label: "lg (16px)", cls: "rounded-[var(--nbos-radius-lg)]" },
                { label: "xl (22px)", cls: "rounded-[var(--nbos-radius-xl)]" },
                { label: "full", cls: "rounded-[var(--nbos-radius-full)]" },
              ].map((r) => (
                <div
                  key={r.label}
                  className={`flex h-16 items-center justify-center border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] text-xs font-semibold shadow-[var(--nbos-shadow-card)] ${r.cls}`}
                >
                  <span className="nbos-mono text-[11px]">{r.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </PagePanel>
    </div>
  );
}
