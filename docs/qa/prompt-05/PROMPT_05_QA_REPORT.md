# NBOS V1 — Prompt 05 Visual & Functional QA Report

- **Date:** 2026-12-18
- **Target Branch / Baseline:** `main` (building on baseline commit `74343b17648ef0bdaad524f4dfdf988ecbbc243f`)
- **Methodology:** Automated full-stack Playwright E2E workflows (`E2E_FULL_STACK=1`) + live Chrome screenshot capture script against FastAPI + Next.js production build across Desktop (`1440x900`, Light & Dark modes), Tablet (`768x1024`), and Mobile (`390x844`), followed by visual inspection of rendered PNG screenshots.

---

## 1. Visual Defects Found & Fixed During Inspection

| Defect Observed | Screenshot / Breakpoint | Root Cause & Fix Applied |
| :--- | :--- | :--- |
| Project Detail `<h1 class="nbos-page-title">` wrapped vertically word-by-word (`APX-101 — / Apex / Cloud...`) at `768px` Tablet width when 5 action buttons appeared beside it. | `19-tablet-view.png` (`768x1024`) | `WorkspacePageHeader` (`apps/web/src/components/layout/workspace-frame.tsx`) used `sm:flex-row sm:items-end` with `sm:shrink-0` on `actions`, starving the title at `640px-1023px`. Changed to `lg:flex-row lg:items-end` with `min-w-0 flex-1` and flexible action wrapping. Verified fixed in re-captured `19-tablet-view.png`. |
| Filter search inputs clipped placeholders (`Search title or descriptior`) when adjacent Selects shared tight flex rows, and Projects Directory progress column wrapped full project titles inside progress bars. | `01-project-overview-light.png`, `08-task-overview.png` (`1440x900`) | Updated search field classes to `min-w-[260px] flex-1 basis-[260px]` in `projects/page.tsx` and `tasks/page.tsx`, and simplified `<ProgressBar>` in `projects/page.tsx` table column to avoid repeating `{p.name} progress` vertically above each bar. Verified fixed in re-captured screenshots. |
| Duplicate `"Add task"` button in Overview + header caused Playwright strict-mode collision and redundant visual CTA repetition. | `phase2-workflow.spec.ts` / Project Detail Overview | Replaced duplicate Overview panel `"Add task"` button with contextual `"Filter & manage ->"` tab switch while retaining the authoritative header `"Add task"` CTA. |
| Organization members dropdown loaded empty array because UI expected `PaginatedResponse<MemberRead>` while `GET /members` returns `MemberRead[]`. | `projects/page.tsx`, `projects/[projectId]/page.tsx`, `tasks/page.tsx`, `tasks/[taskId]/page.tsx` | Updated member fetch handlers to parse direct `MemberRead[]` array responses (while remaining compatible with `.items` test fixtures). Verified populated member dropdowns in live E2E and screenshots `05`, `06`. |

---

## 2. Viewport Overflow & Layout Audit

All 19 rendered screens passed horizontal overflow verification (`document.documentElement.scrollWidth <= document.documentElement.clientWidth`):

| Screen / Viewport | File | Measured (`scrollWidth / clientWidth`) | Result |
| :--- | :--- | :--- | :--- |
| Project Overview — Light (`1440x900`) | `screenshots/01-project-overview-light.png` | `1440 / 1440` | Pass |
| Project Overview — Dark (`1440x900`) | `screenshots/02-project-overview-dark.png` | `1440 / 1440` | Pass |
| Project List (`1440x900`) | `screenshots/03-project-list.png` | `1440 / 1440` | Pass |
| Project Detail Workspace (`1440x900`) | `screenshots/04-project-detail.png` | `1440 / 1440` | Pass |
| Create Project Modal (`1440x900`) | `screenshots/05-project-creation.png` | Modal centered | Pass |
| Project Members Tab (`1440x900`) | `screenshots/06-project-members.png` | `1440 / 1440` | Pass |
| Project Milestones Tab (`1440x900`) | `screenshots/07-milestone-view.png` | `1440 / 1440` | Pass |
| Task Overview (`1440x900`) | `screenshots/08-task-overview.png` | `1440 / 1440` | Pass |
| My Work Hub (`1440x900`) | `screenshots/09-my-work.png` | `1440 / 1440` | Pass |
| Task List (`1440x900`) | `screenshots/10-task-list.png` | `1440 / 1440` | Pass |
| Task Board — Kanban (`1440x900`) | `screenshots/11-task-board.png` | `1440 / 1440` | Pass |
| Task Calendar View (`1440x900`) | `screenshots/11b-task-calendar.png` | `1440 / 1440` | Pass |
| Task Details (`1440x900`) | `screenshots/12-task-details.png` | `1440 / 1440` | Pass |
| Create Task Modal (`1440x900`) | `screenshots/13-task-creation.png` | Modal centered | Pass |
| Empty Project State (`1440x900`) | `screenshots/14-empty-project-state.png` | `1440 / 1440` | Pass |
| Empty Task State (`1440x900`) | `screenshots/15-empty-task-state.png` | `1440 / 1440` | Pass |
| Permission-Restricted State (`1440x900`) | `screenshots/16-permission-restricted-state.png` | `1440 / 1440` | Pass |
| Mobile Project View (`390x844`) | `screenshots/17-mobile-project-view.png` | `390 / 390` | Pass |
| Mobile Task View (`390x844`) | `screenshots/18-mobile-task-view.png` | `390 / 390` | Pass |
| Tablet Project Detail View (`768x1024`) | `screenshots/19-tablet-view.png` | `768 / 768` | Pass |

---

## 3. PostgreSQL 16 Verification Note

- Local Windows host does not have Docker or PostgreSQL 16 binaries (`psql`, `pg_isready`, `initdb` absent).
- Backend Pytest (`sqlite+aiosqlite`), Vitest (`jsdom`), and full-stack Playwright E2E tests ran cleanly against SQLite runtime databases.
- Additive Alembic migration `0011_project_task_v1_workflows.py` was validated for offline PostgreSQL SQL DDL emission (`alembic upgrade 0010_crm_erp_finance_v1_enhancements:head --sql` and downgrade SQL), while live PostgreSQL 16 execution remains deferred to CI (`.github/workflows/ci.yml` `backend-quality-and-postgres` + `e2e-full-stack` using `pgvector/pgvector:pg16`).
