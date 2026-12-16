# NBOS Public Website Quality Assurance Report

**Verification Environment:** Windows 11 · Node.js · Next.js `16.5.1` (`output: "standalone"`) served locally on `http://127.0.0.1:3100` · Headless Google Chrome (`1440×900`, `1280×800`, `768×1024`, `375×812`).

---

## 1. Automated Toolchain Checks (Latest Run)

| Check | Scope / Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| TypeScript Strict Check | `npx tsc --noEmit` | **PASS (0 errors)** | Includes `noUncheckedIndexedAccess` validation |
| ESLint | `npm run lint` (`eslint .`) | **PASS (0 errors, 0 warnings)** | Verified React 19 `react-hooks` compliance cleanly |
| Vitest Unit & Integration | `npx vitest run --no-file-parallelism` | **PASS (10 files, 26/26 tests)** | Covers `MarketingHeader` dropdowns/drawer, interactive Homepage tabs, AI prompt switching, `Modules` catalog lookup, `SolutionsExplorer`, `ResourcesExplorer`, `ContactForm` (`400`/`503`), and `POST /api/contact` |
| Production Build | `next build` (Turbopack) | **PASS (`41/41` routes generated)** | All public marketing pages static/SSG; `/api/contact` dynamic |

---

## 2. Live Browser, Accessibility, SEO & Interactive QA

Executed via Playwright + Google Chrome (`qa_run.mjs`) against the rebuilt `standalone` server:

- **Console & Runtime Hygiene:**
  - Zero `pageerror` exceptions across all inspected routes (`/`, `/platform`, `/modules`, `/modules/crm`, `/modules/finance`, `/solutions`, `/pricing`, `/resources`, `/about`, `/contact`, `/login`, `/register`).
  - Zero unexpected network failures or broken assets (`failedRequests: []`). During the explicit Contact form submission test without `NBOS_CONTACT_WEBHOOK_URL`, `/contact` accurately displayed HTTP `503` unconfigured status (`"Delivery Channel Not Configured on This Environment"`) alongside the copy-summary fallback—never simulating fake success.
- **Landmarks, Links & Heading Hierarchy:**
  - Every public marketing route verified `<header>`, `<main>`, `<footer>`, exactly `1` `<h1>`, and `0` placeholder `<a href="#">` links.
  - All inspected SEO tags confirmed unique `<title>`, non-empty `<meta name="description">`, `<link rel="canonical">`, plus HTTP `200` on `/robots.txt` and `/sitemap.xml`.
- **Interactive Controls Tested in Chrome:**
  - Desktop header `Modules` dropdown open + `Escape` close.
  - Connected ecosystem `06 Finance Invoice` stage switch.
  - Module showcase tab switch to `Finance`.
  - AI prompt switch (`"Which invoices are outstanding?"`).
  - Mobile navigation drawer (`375×812`) toggle (`#mobile-marketing-drawer`).
  - Homepage `foundation.spec.ts` equivalent user flow (`One platform. Every business. Its own operating system.` visible -> click `"Create workspace"` -> `/register` renders `"Create your account"`).
- **Responsive Overflow Audit (`scrollWidth === innerWidth`):**
  - `1440×900` Desktop (`/` and all supporting routes): **PASS (0px overflow)**
  - `1280×800` Standard Laptop (`/`): **PASS (0px overflow)**
  - `768×1024` Tablet (`/`): **PASS (0px overflow)**
  - `375×812` Mobile (`/`): **PASS (0px overflow)**

---

## 3. Screenshots Captured & Visually Inspected

All required screenshots were captured and reviewed visually:
1. `01-homepage-hero.png` — Editorial asymmetric hero & floating layered NBOS preview (`z-10` layering refined after initial review).
2. `02-homepage-product-viz.png` — Workspace introduction & structured pillars.
3. `03-module-showcase.png` — Finance showcase tab & tabular invoice preview.
4. `04-connected-business.png` — Interactive 7-stage connected commercial thread.
5. `05-ai-section.png` — Permission-scoped AI assistant + v1/Phase 4 scope cards.
6. `06-platform.png` — `/platform` architecture page.
7. `07-modules.png` — `/modules` directory page.
8. `08-solutions.png` — `/solutions` scenario configurator.
9. `09-pricing.png` — `/pricing` plan architecture & capability table.
10. `10-about.png` — `/about` product philosophy & communication commitment.
11. `11-contact.png` & `11b-contact-unconfigured.png` — `/contact` idle form + live HTTP `503` unconfigured diagnostic banner.
12. `12-mobile-homepage.png` — `375×812` responsive hero (`rounded-md` pill adjustment applied after initial mobile inspection).
13. `13-mobile-nav.png` — `375×812` expanded mobile navigation drawer.

---

## 4. Visual Defects Found & Fixed During QA

1. **Hero Floating Preview Layer Clipping:** Initial inspection of `01-homepage-hero.png` showed the primary workspace panel clipping the top edge of the lower `Finance · Server Ledger` and `AI Governance Queue` cards. Resolved by adding `relative z-10` on the foreground strip (`product-previews.tsx`) and `lg:pb-10` breathing space inside the workspace body; confirmed clean in recaptured screenshot.
2. **Mobile Hero Eyebrow Radius Wrapping:** Initial `12-mobile-homepage.png` showed full pill borders (`rounded-full`) awkwardly wrapping multi-line badge text on `375px` width. Adjusted to `rounded-[var(--nbos-radius-md)] sm:rounded-[var(--nbos-radius-full)]` in `hero-section.tsx`; verified crisp in recapture.
3. **Public Unauthenticated Auth Poll Noise:** Live Chrome checks caught `AuthProvider` polling `/api/v1/auth/me` on `/platform`, `/modules`, etc. when backend port `8000` is stopped. Updated `isPublicUnauthSurface` in `auth-context.tsx` to skip unauthenticated background session lookups on public marketing routes when no CSRF cookie is set.

---

## 5. Known Limitations / Verification Boundaries

- Default `npx playwright test` CLI targets Playwright's bundled `chromium_headless_shell` binary (uninstalled locally to conserve C: system drive space); Chrome E2E verification executed instead against installed system Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`) matching exact `e2e/foundation.spec.ts` assertions.
- Outbound contact webhook forwarding (`POST /api/contact` HTTP `200` upstream path) is verified cleanly via Vitest unit test with mocked `fetch`; live end-to-end delivery requires setting `NBOS_CONTACT_WEBHOOK_URL` in deployment environment variables.
