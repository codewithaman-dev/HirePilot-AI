# HirePilot AI — UI, Design System & Responsive Audit

> **Audit type:** Static source-code audit (`frontend/`). **Runtime Playwright / browser viewport audit has NOT been executed yet.** No application code was modified.
> **Date:** Baseline pre-refactor audit.

## 1. Frontend Framework & Exact Versions

Source: [package.json](file:///d:/project/HirePilot%20AI/frontend/package.json) (`type: "module"`, `private: true`).

| Layer | Package | Declared Range | Notes |
| --- | --- | --- | --- |
| Framework | `next` | `^16.5.3` | App Router, `output: "standalone"` ([next.config.ts](file:///d:/project/HirePilot%20AI/frontend/next.config.ts#L12)), `proxy.ts` convention |
| Runtime | `react` / `react-dom` | `^19.3.1` | React 19 |
| Language | `typescript` | `^5.9.3` | `strict: true`, `@/*` -> `./src/*` ([tsconfig.json](file:///d:/project/HirePilot%20AI/frontend/tsconfig.json#L7-L23)) |
| Styling | `tailwindcss` / `@tailwindcss/postcss` | `^4.3.5` | CSS-first `@theme inline` ([globals.css](file:///d:/project/HirePilot%20AI/frontend/src/app/globals.css#L92-L143)) |
| Animations | `motion` + `tw-animate-css` | `^15.0.3` / `^1.5.0` | Wrapped in `<MotionConfig reducedMotion="user">` ([providers.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/providers.tsx#L27)) |
| UI Primitives | `radix-ui` + `class-variance-authority` + `clsx` + `tailwind-merge` | `^1.9.1` / `^0.7.1` / `^2.1.1` / `^3.7.3` | shadcn/ui `new-york` style, `rsc: true`, `baseColor: "slate"` ([components.json](file:///d:/project/HirePilot%20AI/frontend/components.json)) |
| Icons | `lucide-react` | `^1.94.0` | Imported across 84 files |
| Data / Forms | `@tanstack/react-query` / `react-hook-form` / `@hookform/resolvers` / `zod` | `^5.108.9` / `^7.94.0` / `^7.0.22` / `^4.6.7` | Client-side querying & validation |
| Auth | `@supabase/ssr` / `@supabase/supabase-js` | `^0.12.7` / `^2.120.1` | Supabase SSR session middleware in [proxy.ts](file:///d:/project/HirePilot%20AI/frontend/src/proxy.ts) |
| Toasts | `sonner` | `^2.0.8` | `<Toaster position="top-right" richColors closeButton />` ([providers.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/providers.tsx#L30)) |
| Test / Lint | `vitest` / `vite` / `eslint` / `eslint-config-next` | `^5.1.2` / `^8.4.4` / `^10.17.0` / `^16.5.3` | `environment: "node"` ([vitest.config.ts](file:///d:/project/HirePilot%20AI/frontend/vitest.config.ts#L6)) — unit/schema tests only, no DOM/Playwright tests |

Scripts defined: `dev`, `build`, `start`, `lint`, `typecheck`, `test` ([package.json](file:///d:/project/HirePilot%20AI/frontend/package.json#L6-L13)). Non-destructive baseline check results: `npm run typecheck` exit `0`, `npm run lint` exit `0`, `npm test` exit `0` (**16 test files, 99 tests passed** in 10.16s via `vitest run`). `npm run build` was not run during this read-only audit.

## 2. Current Design Tokens & Styling Approach

- **CSS variables & `@theme inline`:** Defined in [globals.css](file:///d:/project/HirePilot%20AI/frontend/src/app/globals.css#L6-L143) with both `:root` and `.dark` blocks, plus `--hp-*` brand tokens (`#101828`, `#1D2939`, `#635BFF`, `#14B8A6`, `#F8FAFC`, `#FFFFFF`, `#667085`, `#E2E8F0`).
- **Fonts:** `Inter` (`--font-inter`) and `JetBrains_Mono` (`--font-jetbrains-mono`) loaded via `next/font/google` with `display: "swap"` in [layout.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/layout.tsx#L7-L17) and duplicated in [global-error.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/global-error.tsx#L6-L16).
- **Major styling drift — hardcoded hex literals:** Despite defining semantic CSS variables, source files contain **1,600+ hardcoded hex occurrences**: `#667085` (480), `#101828` (371), `#E2E8F0` (325), `#635BFF` (268), `#F8FAFC` (160), `#14B8A6` (101), `#1D2939` (81), `#475467` (69), `#0F766E` (43), `#F1F5F9` (32), `#CBD5E1` (21), `#5248E5` (16), `#5249F5` (5), `#4F46E5` (2).
  - Consequences: `.dark` tokens in [globals.css](file:///d:/project/HirePilot%20AI/frontend/src/app/globals.css#L58-L89) are ineffective if toggled; border token uses `#E2E8F0` instead of the target `#EAECF0`; accent hover drifts between `#5248E5` ([chat-composer.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/assistant/chat-composer.tsx#L184), [evaluations/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/evaluations/page.tsx#L231)) and `#5249F5` ([button.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/ui/button.tsx#L15), [global-error.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/global-error.tsx#L53)).
- **Missing semantic status tokens:** No `--success` (`#12B76A`), `--warning` (`#F79009`), or `--error` (`#F04438`) tokens; `--destructive` is `#DC2626` ([globals.css](file:///d:/project/HirePilot%20AI/frontend/src/app/globals.css#L34)). Components mix Tailwind `amber-*`, `red-*`, `teal-*`, and `#F59E0B` ([matching-activity-charts.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/dashboard/matching-activity-charts.tsx#L30)).

## 3. Reusable Components Inventory (`frontend/src/components/`)

| Group | Count | Files |
| --- | --- | --- |
| `ui/` (shadcn/ui primitives) | 18 | `alert-dialog`, `avatar`, `badge`, `button`, `card`, `dialog`, `dropdown-menu`, `input`, `label`, `popover`, `scroll-area`, `select`, `separator`, `sheet`, `skeleton`, `table`, `tabs`, `tooltip` |
| `shared/` | 5 | `confirm-dialog`, `database-status-card`, `empty-state`, `error-state`, `loading-skeleton` |
| `layout/` | 3 | `app-shell`, `app-sidebar`, `top-nav` |
| `admin/` | 2 | `admin-shell`, `admin-charts` |
| `auth/` | 2 | `auth-card-shell`, `password-input` |
| `dashboard/` | 7 | `dashboard-utils`, `kpi-grid`, `matching-activity-charts`, `operations-panels`, `pipeline-chart`, `recent-tables`, `welcome-header` |
| `candidates/` | 7 | `candidate-badges`, `candidate-directory-filters`, `candidate-directory-table`, `candidate-edit-drawer`, `candidate-profile-header`, `candidate-resume-preview`, `candidate-structured-profile` |
| `resumes/` | 5 | `resume-library-table`, `resume-preview-dialog`, `resume-status-badge`, `resume-upload-helpers`, `resume-uploader` |
| `jobs/` | 6 | `job-badges`, `job-detail-sheet`, `job-filters`, `job-form-sheet`, `jobs-summary-cards`, `jobs-table` |
| `matching/` | 6 | `candidate-comparison-dialog`, `match-detail-drawer`, `matching-filters-bar`, `ranked-matches-list`, `score-bar`, `scoring-weights-editor` |
| `assistant/` | 9 | `approval-checkpoint-card`, `candidate-result-cards`, `chat-composer`, `chat-message-list`, `conversation-sidebar`, `rag-index-status-bar`, `semantic-search-panel`, `source-citation-panel`, `tool-activity-timeline` |
| `interviews/` | 2 | `interview-calendar-grid`, `interview-form-dialog` |
| `approvals/` | 2 | `approval-decision-dialog`, `approval-detail-sheet` |
| `evaluations/` | 2 | `eval-charts`, `eval-run-detail-sheet` |
| `settings/` | 5 | `account-health-tab`, `integrations-tab`, `organization-tab`, `profile-tab`, `team-roles-tab` |

## 4. Anti-Generic / Unslop Audit

| Check | Status | Evidence |
| --- | --- | --- |
| Gradients (`bg-gradient-*` / `bg-linear-*`) | **PASS** | 0 gradient utility hits across `frontend/src/`. Clean flat enterprise surfaces. |
| Glassmorphism / heavy blur | **PASS (minor)** | Only subtle `backdrop-blur-[1px]` on modal/sheet/alert overlays ([dialog.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/ui/dialog.tsx#L41), [sheet.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/ui/sheet.tsx#L39), `alert-dialog.tsx:39`). |
| Emoji icons | **PASS** | 0 emoji characters detected across `frontend/src/`. All icons use `lucide-react`. |
| Fake / hardcoded metrics | **PASS** | No fake KPI numbers or placeholder metrics. Demo/mock states for calendar/email are transparently labeled (e.g., [approvals/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/approvals/page.tsx#L351-L357), [assistant/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/assistant/page.tsx#L678-L686), [page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/page.tsx#L92-L94)). |
| Micro-typography (`<12px`) | **FAIL (Medium)** | **165 occurrences** of `text-[10px]`/`text-[11px]` across tables, badges, calendar cells, and helper copy (e.g., [interview-calendar-grid.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/interviews/interview-calendar-grid.tsx#L126), [interview-calendar-grid.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/interviews/interview-calendar-grid.tsx#L204), [candidate-directory-table.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/candidates/candidate-directory-table.tsx#L118), [jobs-table.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/jobs/jobs-table.tsx#L102), [admin-shell.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/admin/admin-shell.tsx#L90)). Hurts legibility and enterprise polish. |
| Card repetition & visual hierarchy | **WARN** | Dashboard and admin pages wrap nearly every section in identical `rounded-xl border border-[#E2E8F0] bg-white` boxes ([page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/page.tsx#L185-L220), [welcome-header.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/dashboard/welcome-header.tsx#L53), [evaluations/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/evaluations/page.tsx#L251-L252)). Consider softer typographic grouping and section dividers where cards aren't interactive. |
| Public marketing / landing experience | **GAP** | `/` renders the authenticated workspace shell with an auth-gated `EmptyState` ([page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/page.tsx#L83-L120)) — there is no dedicated public SaaS marketing landing page at `/` or public routes (`/features`, `/pricing`, `/security`, etc.). |
| Accessibility gaps | **WARN** | Good foundations (`Skip to main content` in [app-shell.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/layout/app-shell.tsx#L30-L35) & [admin-shell.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/admin/admin-shell.tsx#L179-L184), `aria-current="page"`, `reducedMotion="user"`). Gaps: (1) Accent badge text `#635BFF` on `bg-[#635BFF]/10` (`#F1F0FF` approx) yields **4.17:1**, failing WCAG AA `4.5:1` for small text ([badge.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/ui/badge.tsx#L13)); (2) Missing `<h1>` on `/` when unconfigured/unauthenticated/onboarding ([page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/page.tsx#L50-L152) renders `EmptyState` `<h2>`); (3) **67 compact control/avatar height hits** (`h-5`/`h-6`/`h-7`/`size-5`/`size-6`/`size-7`) risk `<44×44px` touch targets; (4) `interview-calendar-grid.tsx:136` uses clickable `<div onClick>` without keyboard handler/role (day button inside exists, outer cell isn't accessible). |
| Oversized monolithic UI files | **WARN** | `assistant/page.tsx` (899 lines), `matching/page.tsx` (837 lines), `job-form-sheet.tsx` (748 lines), `admin/users/page.tsx` (689 lines), `resume-library-table.tsx` (669 lines), `resume-uploader.tsx` (620 lines). |

## 5. Responsive Audit Across All 10 Required Viewports (Static Code Analysis)

> **Important:** Findings below are derived strictly from static inspection of Tailwind breakpoints, container widths, table wrappers, dialogs, sheets, and inline styles. **Actual browser overflow, clipping, and touch-target measurements require a runtime Playwright pass (not yet run).**

### High-Severity Code-Level Risks

1. **Inline non-responsive grid inside comparison modal** — [candidate-comparison-dialog.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/matching/candidate-comparison-dialog.tsx#L249-L256): Uses inline `style={{ gridTemplateColumns: repeat(N, minmax(0, 1fr)) }}`. Comparing 3 candidates at `320px`–`600px` forces 3 columns inside a `max-w-[calc(100%-2rem)]` dialog (~85px per column at 320px).
2. **Default `SheetContent` widths on small phones** — [sheet.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/ui/sheet.tsx#L61-L65): `side="right"` defaults to `w-3/4` (240px at 320px); `side="left"` uses fixed `w-72` (288px at 320px, leaving only 32px overlay). Note: individual sheets like `job-form-sheet.tsx:363` and `admin/users/page.tsx:465` override to `w-full sm:max-w-*`, whereas [app-sidebar.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/layout/app-sidebar.tsx#L142) and [admin-shell.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/admin/admin-shell.tsx#L193) keep `w-72`.
3. **Forced horizontal scroll on calendar grid** — [interview-calendar-grid.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/interviews/interview-calendar-grid.tsx#L119-L121): `min-w-[680px]` inside `overflow-x-auto`. Scrolls horizontally on `320–600px`, `768px` (tight), and even `1024px`? (`1024 - 256 sidebar - 64 padding = 704px` -> barely fits!). No mobile agenda/list view fallback.
4. **Data tables without mobile card fallback** — Only `resume-library-table.tsx:325` uses `hidden md:block` with a mobile card view. The following tables rely solely on `overflow-x-auto` + `whitespace-nowrap` ([table.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/ui/table.tsx#L9), [table.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/ui/table.tsx#L71), [table.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/ui/table.tsx#L84)):
   - [candidate-directory-table.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/candidates/candidate-directory-table.tsx#L75)
   - [jobs-table.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/jobs/jobs-table.tsx#L79)
   - [admin/users/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/admin/users/page.tsx#L314), `admin/organizations/page.tsx:231`, `admin/agent-logs/page.tsx:166`, `admin/audit-logs/page.tsx:160`, `admin/ai-monitoring/page.tsx:165`
   - [evaluations/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/evaluations/page.tsx#L403), [evaluations/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/evaluations/page.tsx#L520)
   - [interviews/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/interviews/page.tsx#L416)
   - `settings/team-roles-tab.tsx:252,397`
5. **Fixed-width filter inputs & search boxes** — `min-w-[220px]` + `w-[152px]`/`w-[160px]`/`w-[172px]`/`w-[230px]` in `admin/users/page.tsx:201,234,259`, `admin/agent-logs/page.tsx:84,112`, `admin/audit-logs/page.tsx:74,106`, `admin/organizations/page.tsx:144,177`, [evaluations/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/evaluations/page.tsx#L214), [evaluations/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/evaluations/page.tsx#L497). On `320px`, `min-w-[220px]` inside flex rows can force wrapping or tight fit alongside padding.
6. **Sub-44px touch targets on mobile** — `h-7` (`28px`) buttons/triggers in [chat-composer.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/assistant/chat-composer.tsx#L90), [chat-composer.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/assistant/chat-composer.tsx#L114), [candidate-directory-table.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/candidates/candidate-directory-table.tsx#L247), [conversation-sidebar.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/assistant/conversation-sidebar.tsx#L137), `size-6` (`24px`) icon buttons in [conversation-sidebar.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/assistant/conversation-sidebar.tsx#L232) and [interview-calendar-grid.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/interviews/interview-calendar-grid.tsx#L153). Default `Button` is `h-9` (`36px`) and `sm` is `h-8` (`32px`) ([button.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/ui/button.tsx#L27-L31)).
7. **Assistant workspace height & 3-pane breakpoint** — [assistant/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/assistant/page.tsx#L729): `h-[calc(100dvh-220px)] min-h-[460px]` at `320×568` means `min-h-[460px]` + header + RAG status bar forces page scroll inside a fixed-height chat shell; at `xl:` (`1280px`), `grid-cols-[260px_minmax(0,1fr)_330px]` minus `256px` sidebar and `64px` padding leaves only **`370px`** for the center chat pane!
8. **Inline PDF `<iframe>` heights** — [candidate-resume-preview.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/candidates/candidate-resume-preview.tsx#L428) (`h-[520px]`) and [resume-preview-dialog.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/resumes/resume-preview-dialog.tsx#L199) (`h-[52vh]`) — mobile Safari/Chrome often render PDF iframes poorly without download fallback prominence.

### Per-Viewport Risk Matrix

| Viewport | Class | Primary Static-Audit Risks |
| --- | --- | --- |
| `320×568` | Small phone | `candidate-comparison-dialog.tsx:251` 3-col inline grid (~85px/col); `sheet.tsx:64` `w-72` drawer leaves 32px; `w-3/4` default right sheet is 240px; `interview-calendar-grid.tsx:120` `min-w-[680px]` scrolls; all tables except resumes scroll horizontally; `h-7`/`size-6` touch targets; `assistant/page.tsx:729` `min-h-[460px]` crowds `568px` height. |
| `375×812` | Standard phone | Same comparison modal inline grid, horizontal table scroll on candidates/jobs/admin/evaluations/interviews/settings, `min-w-[680px]` calendar scroll, `h-7`/`size-6` touch targets, `h-9` default buttons `<44px`. |
| `430×932` | Large phone | Same table/calendar/modal risks; filter bars with `w-[230px]` (`evaluations/page.tsx:214`) wrap unevenly. |
| `600×960` | Small tablet / foldable | `sm:` active (`640px` NOT yet active!). `sm:grid-cols-2` KPI cards still 1-column; `top-nav.tsx:144` search hidden until `md:`. Tables/calendar still scroll horizontally. |
| `768×1024` | Tablet portrait | `md:` active, `lg:` NOT active (sidebar remains drawer). `candidate-comparison-dialog.tsx:251` works better for 2 cols, tight for 3. `interviews` calendar `min-w-[680px]` fits tightly with 48px padding (`768-48=720px`). Candidate/jobs/admin tables fit tighter or scroll slightly. |
| `1024×1366` | Tablet landscape / compact laptop | `lg:` active: `w-64` (256px) sidebar turns on permanently (`app-sidebar.tsx:134`, `admin-shell.tsx:186`), leaving `768px` total / `704px` inner content (`px-8`). `lg:grid-cols-[260px_minmax(0,1fr)]` in `assistant/page.tsx:729` leaves **`444px`** for chat pane! `lg:col-span-7` + `lg:col-span-5` in `candidates/[id]/page.tsx:276` gives ~293px to the PDF iframe! |
| `1280×800` | Standard laptop | `xl:` active (`1280 - 256 - 64 = 960px` inner width). **Critical squeeze:** `assistant/page.tsx:729` uses `xl:grid-cols-[260px_minmax(0,1fr)_330px]` -> center chat column is only **`370px`** wide! `800px` height puts `assistant/page.tsx` at `550px` chat pane height. |
| `1440×900` | Desktop | Comfortable across `max-w-7xl` (`1280px`) container, though `256px` sidebar + `64px` padding leaves `1120px` inner width; assistant 3-pane center column is `530px`. |
| `1920×1080` | Full HD | `max-w-7xl` (`1280px`) centers cleanly inside `1664px` workspace area (`app-shell.tsx:50`, `admin-shell.tsx:261`); empty side gutters ~192px each (good readability, no overstretched prose). |
| `2560×1440` | QHD / ultrawide | `max-w-7xl` (`1280px`) prevents line-length bloat; check `assistant/page.tsx:729` `max-h-[820px]` leaves vertical whitespace below the chat shell. |

## 6. Top 5 UI/UX Fixes (Prioritized)

1. Replace hardcoded hex literals with semantic CSS variables (align border `#EAECF0` and status tokens `#12B76A`, `#F79009`, `#F04438`).
2. Fix `candidate-comparison-dialog.tsx:251` inline grid + add mobile card views for core tables (`candidates`, `jobs`, `interviews`, `admin/*`) + mobile agenda view for `interview-calendar-grid.tsx`.
3. Fix assistant 3-pane breakpoint squeeze at `1280px` (`assistant/page.tsx:729`: move 3rd column to `2xl:` or narrow side panels) and candidate split-view breakpoint (`candidates/[id]/page.tsx:276`: `xl:` instead of `lg:`).
4. Enforce `12px` minimum UI font size (eliminate 165 `text-[10px]`/`text-[11px]` usages) and `>=40-44px` mobile touch targets.
5. Fix WCAG AA contrast on accent badges (`badge.tsx:13`) and ensure every state on `/` renders a single semantic `<h1>`.
