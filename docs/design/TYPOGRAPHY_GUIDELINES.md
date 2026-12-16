# NBOS Typography Guidelines

**Document:** `docs/design/TYPOGRAPHY_GUIDELINES.md`  
**Implementation Files:** `apps/web/src/app/layout.tsx`, `apps/web/src/styles/typography.css`

---

## 1. Selected Typeface Pair

NBOS standardizes **two deliberate Google font families** loaded efficiently via `next/font/google` (`display: "swap"`):

1. **Primary Display & UI Sans — `Manrope` (`--nbos-font-sans`):**
   - Weights loaded: `400` (Regular), `500` (Medium), `600` (SemiBold), `700` (Bold), `800` (ExtraBold).
   - **Rationale:** Combines Swiss geometric precision with open human readability, allowing hero headlines (`-0.035em` tracking, `800` weight) to project strong editorial confidence while keeping dense `14px` CRM, ERP, and ledger interfaces remarkably distinct from generic `Inter` SaaS templates.
2. **Technical & Financial Monospace — `IBM Plex Mono` (`--nbos-font-mono`):**
   - Weights loaded: `400` (Regular), `500` (Medium).
   - **Rationale:** Paired deliberately for tenant slugs, SKUs, invoice IDs (`INV-0001`), RBAC permission codes, keyboard hints (`⌘K`), timestamps, and numeric figures requiring strict horizontal alignment.

---

## 2. Type Scale Specification

| Role | Class / Token | Size | Weight | Line Height | Tracking | Primary Surface Color |
|---|---|---|---|---|---|---|
| **Display XL (Hero)** | `.nbos-display-xl` / `--nbos-text-display-xl` | `clamp(2.5rem, 5vw, 4rem)` (`40px–64px`) | `800` | `1.03` | `-0.035em` | `--nbos-ink-primary` |
| **Display LG (Section Hero)** | `.nbos-display-lg` / `--nbos-text-display-lg` | `clamp(1.875rem, 3.2vw, 2.75rem)` (`30px–44px`) | `800` | `1.08` | `-0.03em` | `--nbos-ink-primary` |
| **Page Title** | `.nbos-page-title` / `--nbos-text-title` | `26px` (`1.625rem`) | `800` | `1.20` | `-0.03em` | `--nbos-ink-primary` |
| **Section Heading** | `.nbos-section-title` / `--nbos-text-h2` | `20px` (`1.25rem`) | `700` | `1.25` | `-0.02em` | `--nbos-ink-primary` |
| **Card / Panel Heading** | `.nbos-card-title` / `--nbos-text-h3` | `15px` (`0.9375rem`) | `700` | `1.30` | `-0.015em` | `--nbos-ink-primary` |
| **Marketing Copy** | `--nbos-text-body-lg` | `16px` (`1rem`) | `400` | `1.60` | `0em` | `--nbos-ink-secondary` |
| **Workspace Body / Table** | `--nbos-text-body` | `14px` (`0.875rem`) | `400–500` | `1.50` | `0em` | `--nbos-ink-primary` |
| **Secondary / Form Control** | `--nbos-text-sm` | `12px` (`0.75rem`) | `500–600` | `1.45` | `0em` | `--nbos-ink-secondary` |
| **Micro Label / Table Header** | `.nbos-label` / `--nbos-text-xs` | `11px` (`0.6875rem`) | `600` | `1.30` | `+0.06em` | `--nbos-ink-muted` |

---

## 3. Operational & Financial Numeric Rules

1. **Enforce Tabular Lining Figures:** Every currency figure, count, date, and delta MUST apply `.nbos-num` (`font-variant-numeric: tabular-nums lining-nums`) or `.nbos-mono` so vertical columns never jitter across updates.
2. **Controlled Measure:** Long-form editorial and assistant explanations cap measure at `68ch` (`max-w-2xl` / `--nbos-prose-max`).
3. **Floor Legibility:** Never set primary readable operational text below `12px`; reserve `10px–11px` strictly for compact metadata keys (`⌘K`), table column headers (`.nbos-label`), and uppercase micro-tags with positive letter-spacing.
