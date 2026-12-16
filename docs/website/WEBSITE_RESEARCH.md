# NBOS Website & Competitor Research

**Document:** `docs/website/WEBSITE_RESEARCH.md`  
**Version:** Version 1 / Prompt 02  
**Brand:** NBOS — Narayana Business Operating Systems  
**Philosophy:** *Your business. Your modules. Your operating system.*

---

## 1. Research Scope & Methodology

Before designing and engineering NBOS's complete public website, we audited the Prompt 1 design system (`docs/design/*`, `apps/web/src/styles/*`, `apps/web/src/components/*`), verified actual FastAPI backend modules/permissions/security controls, and researched 11 global software websites spanning modular business systems, fintech infrastructure, modern productivity, and editorial design tools.

---

## 2. Competitor & Benchmark Product Study

| Website | Primary Sources | Navigation & Conversion Observations | Product Storytelling & Visual Lessons | What NBOS Adopts | What NBOS Avoids |
|---|---|---|---|---|---|
| **Stripe** | [stripe.com](https://stripe.com), [stripe.com/docs/billing](https://stripe.com/docs/billing) | Clean modular product dropdowns pairing interactive sandbox previews with crisp action links; explicit developer + business buyer framing. | High-trust technical accuracy; live-calculated UI examples proving backend rigor before sign-up. | Interactive multi-module previews anchored directly in verified backend mechanics (invoice calculation, role permissions, AI approvals). | Deep API-first code snippets dominating non-technical executive workflows. |
| **Linear** | [linear.app](https://linear.app), [linear.app/blog](https://linear.app/blog) | Minimal single-row nav with instant CTA; showcases speed through tabbed interactive UI previews instead of walls of static screenshots. | Cohesive craft and quiet structural hairlines communicate engineering maturity immediately. | Tabbed, keyboard-accessible interactive UI showcases reflecting our dark obsidian / warm paper system. | Dark-only marketing atmosphere (NBOS uses airy editorial light paper with deliberate dark contrast bands). |
| **Ramp** | [ramp.com](https://ramp.com) | Work-queue-oriented headlines explaining concrete business pain cleanly alongside real UI snippets. | Emphasizes control, exceptions, and approval workflows rather than generic hype. | Operational queues and explicit human-in-the-loop AI/finance control messaging. | Fintech-only identity (NBOS unifies CRM, ERP, Projects, Tasks, Finance, and AI). |
| **Mercury** | [mercury.com](https://mercury.com) | Editorial whitespace, singular calm verdict statements, zero flashing fake widgets. | Demonstrates that B2B financial software can feel composed, refined, and human. | Restrained typography hierarchy, soft analytical tints (`--nbos-tint-ice`), uncluttered vertical rhythm. | Sparse feature explanations that hide multi-module breadth. |
| **Notion** | [notion.com](https://notion.com) | Clear "Everything works together" workspace narrative pairing modular building-block visuals with use-case segmentation (`/solutions`). | Shows individual contributors through enterprise teams adapting one platform differently. | Scenario-driven configuration messaging showing teams choose only the modules they need. | Playful consumer illustrations inside structured accounting/ERP narratives. |
| **Vercel** | [vercel.com](https://vercel.com), [vercel.com/geist](https://vercel.com/geist) | Precision Geist grid sections, interactive architecture flows, clear link routing. | Architectural hairline intersections convey reliability and multi-tenant scale cleanly. | Connected system flow diagrams with crisp hairline framing and strict visual hierarchy. | Abstract developer infrastructure visuals unrelated to business operations. |
| **Attio** | [attio.com](https://attio.com) | Editorial serif/sans contrast paired with ultra-crisp data objects and relational CRM pipeline tables. | Proves B2B SaaS UI previews look best when framed cleanly as native interactive components. | Interactive pipeline cards and record-relationship storytelling (Lead -> Canonical ERP Customer). | Single-category CRM framing. |
| **Framer & Webflow** | [framer.com](https://framer.com), [webflow.com](https://webflow.com) | Clean mega-menus grouping Platform / Solutions / Resources; expressive large-type openings + clean modular preview tabs. | Demonstrates strong editorial pacing and clean section separation across long-form landing pages. | Editorial rhythm blending large type, asymmetric hero depth, and purposeful white space. | Gratuitous parallax, scroll hijacking, or heavy decorative 3D blurs. |
| **Odoo** | [odoo.com](https://odoo.com) | Clear modular app directory, connected suite visualization showing how CRM, Inventory, and Accounting interact cleanly. | Highlights the concrete difference between piecemeal SaaS integrations and an integrated modular OS. | Connected end-to-end flow showing Lead -> Customer -> Project/Tasks -> Finance Ledger + dedicated `/modules/[slug]` directory. | Overcrowded 50-icon app grid that makes initial configuration look overwhelming. |
| **monday.com** | [monday.com](https://monday.com) | Pillar breakdown by Product Suite + Solution Scenarios; explicit workspace configuration storytelling. | Reinforces board/list/project versatility across diverse organizational shapes. | Multi-view operational versatility (Kanban, List, Timeline, Milestones) without cluttered rainbow blocks. | Per-seat price marketing hooks or unverified ROI claims before pricing is finalized. |

---

## 3. Translation of Visual References

1. **Reference 1 (Editorial Hero & Whitespace Composition):**
   - Asymmetric two-column opening pairing oversized bold display typography (`Manrope 800`, `-0.04em` tracking) on the left with overlapping multi-window NBOS software composition and a vertical index selector on the right.
   - Strategic cobalt accent purely on focal CTAs, interactive indicators, and chart points.
2. **Reference 2 (Application Chrome & Workspace Hierarchy):**
   - Reflected directly inside our hero workspace preview, dedicated `/platform` dashboard frame, and module detail previews: obsidian navigation rail + bright rounded workspace sheet + cool ice-blue analytical summary + soft tinted cards (`ice`, `sage`, `sand`, `slate`) + obsidian dark AI/governance blocks.

---

## 4. Final NBOS Positioning & Website Decisions

- **Core Philosophy:** *Your business. Your modules. Your operating system.*
- **Homepage Hero Headline:** *"Everything in your business. Finally connected."*
- **Supporting Message:** *"NBOS brings your people, operations, customers, finances and intelligence into one configurable business operating system."*
- **Hero CTAs:** `"Explore NBOS"` (`/platform`) and `"See how it works"` (`#how-it-works`), supported by quick onboarding links (`"Create workspace"` / `"Get started"` → `/register`).
- **Editorial Honesty Guardrails Applied:**
  - Zero fabricated customer logos, fake testimonials, awards, customer counts, or team headcount numbers.
  - Zero invented pricing tiers or subscription entitlements (`Pricing TBD` / `Custom / Planned` / `Contact Sales` configured centrally).
  - Explicit visual and copy separation between **Implemented v1 capabilities** (RBAC, Tenant Isolation, 6 Core Modules, SSE Assistant, pgvector RAG, SHA-256 Approved Actions, Gemini/OpenAI adapters) and **Planned Phase 4 capabilities** (ML lead scoring/forecasting, SMTP/OAuth/WhatsApp/MCP live syncs).
  - Safe, honest `/contact` backend handling returning transparent unconfigured diagnostics instead of fake confirmation toasts when webhook/SMTP config is absent.
