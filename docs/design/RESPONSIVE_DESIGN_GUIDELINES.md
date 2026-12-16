# NBOS Responsive Design Guidelines

**Document:** `docs/design/RESPONSIVE_DESIGN_GUIDELINES.md`  
**Verification Widths:** Mobile `375px` (`375×812`), Tablet `768px` (`768×1024`), Desktop `1440px` (`1440×900`)

---

## 1. Breakpoint & Container Strategy

| Breakpoint | Width | Layout Behavior |
|---|---|---|
| **Base (Mobile)** | `< 640px` (`375px` baseline) | Single-column editorial & dashboard stacks; sticky compact header; slide-in navigation drawer; stacked card representation of `DataTable`. |
| **Small (`sm:`)** | `>= 640px` | Two-column form/KPI grids; inline header actions; date filters align horizontally. |
| **Medium (`md:`)** | `>= 768px` | Full semantic `DataTable` table columns render cleanly; multi-column Kanban grids expand (`2` columns). |
| **Large (`lg:`)** | `>= 1024px` | Dark obsidian sidebar docks cleanly (`236px` expanded / `74px` collapsed) beside rounded inner workspace frame (`22px` radius). |
| **Extra Large (`xl:`)** | `>= 1280px` | Multi-column Kanban stages (`6` CRM columns, `5` Task columns) and single-row filter toolbars render without wrapping. |

### Content Width Boundaries
- **Public Marketing (`LayoutContainer variant="marketing"`):** `max-w-[1280px]` (`--nbos-container-marketing`) with `px-4 sm:px-6 lg:px-8`.
- **Authenticated Workspace (`LayoutContainer variant="workspace"`):** `max-w-[1152px]` (`--nbos-container-workspace`) nested inside the rounded workspace canvas.
- **Focused Narrow Forms:** `max-w-[736px]` (`--nbos-container-narrow`).

---

## 2. Mobile-First Engineering Rules Observed & Verified

1. **Prevent CSS Grid Horizontal Blowout:** Every responsive grid column wrapper (such as `lg:col-span-7`, `lg:col-span-5`) MUST include `min-w-0` so long URLs, tables, charts, or pill bars wrap rather than expanding `documentElement.scrollWidth` past `375px`.
2. **Wrap Inspection & Tab Bars:** Multi-pill bars (`SectionTabs`) and `AreaTrendChart` floating inspection pills use `max-w-full flex-wrap` and `overflow-x-clip`, keeping charts crisp on narrow viewports without overflow.
3. **Deliberate Table Adaptation:** Rather than forcing horizontal page scrolling across 6-column tables on phones, `DataTable` renders structured key/value mobile cards (`md:hidden`) paired with full tabular rows above `768px` (`hidden md:block`).
4. **Sidebar Transformation:** On `< 1024px`, the fixed desktop sidebar is replaced by a header menu trigger opening an accessible slide-over navigation drawer (`Open navigation` / `Close navigation`) containing full workspace switching, navigation, and sign-out actions.
5. **Verified Responsive QA Result:** All verified routes (`/`, `/app`, `/app/crm`, `/app/finance`, `/app/projects`, `/app/tasks`, `/app/settings`, `/app/design-system`) passed zero-horizontal-overflow checks (`scrollWidth <= clientWidth`) at `375×812`, `768×1024`, and `1440×900`.
