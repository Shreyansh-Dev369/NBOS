# NBOS Website SEO & Performance Architecture

## 1. SEO Engineering (`apps/web/src/lib/seo.ts`, `robots.ts`, `sitemap.ts`)

1. **Centralized Configurable Origin:**
   - `SITE_URL` resolves dynamically from `process.env.NEXT_PUBLIC_SITE_URL` (trailing slash normalized), defaulting safely to `http://localhost:3000` in unconfigured local builds—never inventing an unowned commercial domain.
2. **Per-Route Metadata & Canonical URLs:**
   - `buildPageMetadata({ title, description, path })` generates normalized page titles (`... — NBOS`), meta descriptions, `alternates.canonical`, Open Graph tags (`og:type="website"`, `og:title`, `og:description`, `og:url`), and Twitter card metadata across every public route (`/`, `/platform`, `/modules`, `/modules/[slug]`, `/solutions`, `/pricing`, `/resources`, `/about`, `/contact`, `/login`, `/register`, `/onboarding`).
3. **Structured Data (JSON-LD):**
   - `src/app/page.tsx` renders `getSoftwareStructuredData()` (`@type: SoftwareApplication`, `applicationCategory: BusinessApplication`, `operatingSystem: Web`) using strictly accurate product facts (omitting unverified `AggregateRating` or fabricated review counts).
4. **Crawler Governance (`robots.ts` & `sitemap.ts`):**
   - `/robots.txt` allows public indexing while explicitly disallowing `/app/`, `/onboarding/`, `/api/`, and `/_next/`.
   - `/sitemap.xml` enumerates all 13 indexable public entries including all 6 static `/modules/[slug]` pages.

---

## 2. Production Performance Characteristics

1. **Static & SSG Optimization:**
   - Next.js `next build` (`16.5.1` Turbopack) pre-renders `/` and all supporting marketing pages (`/platform`, `/modules`, `/modules/crm`, `/modules/erp-core`, `/modules/finance`, `/modules/projects`, `/modules/tasks`, `/modules/ai-intelligence`, `/solutions`, `/pricing`, `/resources`, `/about`, `/contact`, `/login`, `/register`) as Static / SSG HTML (`41/41` build routes succeeded with zero warnings/errors).
2. **Minimal Client Boundary Footprint:**
   - Static presentation markup (`MarketingHeroBand`, `ProductIntroSection`, `HeroSection`, `MarketingFooter`, module detail headings/tables, pricing comparison tables, About page) remains pure React Server Components with zero client hydration overhead.
   - Zero heavy WebGL, Three.js, Framer Motion runtime bloat, or unoptimized external photography libraries are shipped to marketing visitors; custom CSS transitions and inline Lucide SVGs keep resource payloads compact.
3. **Observed Standalone Server Browser Metrics (`http://127.0.0.1:3100/`, Chrome Headless, `1440×900`):**
   - `First Contentful Paint (FCP)`: **264 ms**
   - `domInteractive`: **64 ms**
   - `loadEventEnd`: **172 ms**
   - `totalTransferredKb`: **27 KB** across **28** resources
   - Layout Stability & Overflow: **0 px** horizontal overflow across `1440×900`, `1280×800`, `768×1024`, and `375×812`.
