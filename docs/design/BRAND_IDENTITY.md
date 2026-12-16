# NBOS Brand Identity Guidelines

**Document:** `docs/design/BRAND_IDENTITY.md`  
**Brand Name:** NBOS — **Narayana Business Operating Systems**  
**Philosophy:** *Your business. Your modules. Your operating system.*  
**Concept:** **Modern Business Architecture**

---

## 1. Brand Concept & Positioning

NBOS is an international, configurable business operating system that unifies CRM, ERP Core, Finance, Project Management, Task Management, and governed AI inside one strict multi-tenant workspace.

### Brand Personality Attributes
- **Architectural** — Structured, aligned, balanced, intentional geometry.
- **Dependable** — High contrast, plain language, zero flashy gimmicks.
- **Modular** — Independent capabilities connecting cleanly on one backbone.
- **Intelligent** — Clear reasoning boundaries, citations, human-in-the-loop control.
- **International** — Crisp geometric readability uncluttered by cultural clichés or startup slang.

---

## 2. Logo Exploration & Selected Direction

### 2.1 Internal Concepts Evaluated
1. **Concept A — Monolith Keystone Stack:** Three staggered horizontal slabs (`3 / 2 / 1`) symbolizing platform layers. Rejected for looking overly generic (`Notion`/`Webflow`/stack icon similarity at `16px`).
2. **Concept B — Architectural Keystone `N` *(SELECTED)*:** An enclosed rounded monolith (`32×32` unit grid, `rx="7"`) housing two sturdy vertical structural pillars (`4.5` units wide) connected by a precision diagonal keystone beam forming an unmistakable geometric **`N`**, paired with an active top-right **Cobalt Operational Node** (`#1D4ED8` / `#2563EB` accent or solid current-color in monochrome).
   - **Why selected:** Unmistakable at `16×16` favicon/sidebar sizes, scalable up to hero showcase banners, avoids shields/sparkles/clouds/circuit patterns, and visually embodies both **"N" (NBOS)** and **two pillars connected by a shared operational bridge**.
3. **Concept C — Four-Quadrant Perimeter Frame:** Asymmetric 2×2 split squares inside an outer frame. Rejected because sub-pixel gaps blur below `18px`.

### 2.2 Geometric Construction Grid (`32×32` Master ViewBox)
- **Outer Container Monolith:** `x=0..32`, `y=0..32`, rounded corners `rx="7"` (represents the tenant-isolated workspace boundary).
- **Left Vertical Pillar:** `x=7.5` to `x=11.5`, `y=7.5` to `y=24.5` (`4u` width).
- **Right Vertical Pillar:** `x=20.5` to `x=24.5`, `y=13.5` to `y=24.5` (clean modular notch on top-right seating the active Operational Node).
- **Diagonal Keystone Bridge:** Polygons connecting left pillar top (`11.5, 7.5`) to right pillar bottom (`20.5, 24.5`) creating a cohesive solid vector glyph (`fillRule="nonzero"`).
- **Operational Node Square:** Sharp rounded `4.2×4.2` square (`rx="1.2"`) positioned cleanly at `(20.4, 7.5)` aligned horizontally with top pillar baseline (`y=7.5`) and vertically flush with the right pillar (`x=24.5`), colored in brand cobalt (`#2563EB` / `#60A5FA` dark, or solid monochrome ink).

---

## 3. Logo Variations & File Assets

All scalable SVG assets are checked into `apps/web/public/brand/` alongside typed React primitives in `apps/web/src/components/brand/`:

| Variation | Asset File | React Component Usage | Intended Context |
|---|---|---|---|
| **Primary Horizontal (Light)** | `/brand/nbos-logo-horizontal-light.svg` | `<NbosWordmark theme="light" />` | Light marketing headers, docs, white surfaces |
| **Primary Horizontal (Dark)** | `/brand/nbos-logo-horizontal-dark.svg` | `<NbosWordmark theme="dark" />` | Dark obsidian shell headers, footers, dark mode |
| **Symbol Mark (Light)** | `/brand/nbos-mark-light.svg` | `<NbosMark tone="light" />` | Light icon slots, small badges, auth anchors |
| **Symbol Mark (Dark)** | `/brand/nbos-mark-dark.svg` | `<NbosMark tone="dark" />` | Dark cards, collapsed dark sidebar anchor |
| **Monochrome Mark & Wordmark** | `/brand/nbos-mark-mono.svg`, `/brand/nbos-logo-mono.svg` | `<NbosMark tone="mono" />`, `<NbosWordmark theme="mono" />` | Print, PDF exports, single-ink legal/invoices |
| **Compact Sidebar Badge** | `/brand/nbos-badge-compact.svg` | `<BrandBadge />` | Top-left warm-ivory badge inside the dark obsidian OS sidebar |
| **Favicon** | `apps/web/src/app/icon.svg` | Native Next.js App Router icon | Browser tabs, bookmarks, installed PWA icons |

---

## 4. Wordmark Typography & Spacing

- **Wordmark Typeface:** `Manrope` Bold (`800`), tight tracking (`-0.03em`), uppercase **`NBOS`**.
- **Subtitle Extension (Optional):** **`Narayana Business OS`** (`10px`, `500` weight, `+0.02em` tracking) or **`BUSINESS OS`** (`9.5px`, `IBM Plex Mono`, `+0.08em` uppercase) strictly in shell/editorial lockups.
- **Lockup Ratio:** Symbol badge height equals `2.0x` cap-height of **`NBOS`** (`32px` badge next to `16px` wordmark, or `36px` sidebar badge next to `14px` stacked wordmark), with `10px` horizontal gap (`0.625rem`).

---

## 5. Clear Space, Minimum Sizes & Incorrect Usage

### 5.1 Clear Space & Sizing
- **Minimum Clear Space:** Reserve a clear zone equal to `0.5 × mark width` (half the monolith height) around all four sides of horizontal lockups and symbol badges.
- **Minimum Render Size:**
  - Symbol-only mark (`NbosMark`): `16px × 16px` digital (`4mm` print).
  - Horizontal logo (`NbosWordmark`): `92px` total width (`24mm` print). Never include `"Narayana Business OS"` subtitle below `120px` lockup width.

### 5.2 Usage Don'ts
- **Never** recolor the Operational Node in gradients, neon greens, or rainbow accents.
- **Never** distort proportions, rotate the Keystone `N`, add drop-shadows behind the vector glyph, or outline the mark with dashed strokes.
- **Never** place the dark-ink wordmark on dark graphite/black (`#121317`) or the light-ink wordmark on warm paper (`#F8F7F4`) or pure white (`#FFFFFF`).
- **Never** pair `NBOS` with decorative AI sparkles, circuit boards, or shields.

---

## 6. Approved Brand Color Combinations

| Background Surface | Monolith Container | `N` Pillars & Bridge | Operational Node | Wordmark Text |
|---|---|---|---|---|
| **Warm Paper (`#F8F7F4`) / White (`#FFFFFF`)** | `#111318` | `#F8F7F4` | `#2563EB` (Cobalt) | `#111318` |
| **Dark Obsidian (`#121317` / `#08090B`)** | `#F3EFE6` (Warm Ivory) | `#121317` | `#1D4ED8` (Cobalt) | `#F4F2EC` |
| **Monochrome Print / Invoice PDF** | `currentColor` (`#111318`) | `#FFFFFF` | `#FFFFFF` (`opacity: 0.72` or solid `#111318` cutout) | `currentColor` |
