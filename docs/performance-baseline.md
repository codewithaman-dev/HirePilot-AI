# HirePilot AI — Performance Baseline

> **Baseline status:** Static code & dependency audit only. **Actual Lighthouse scores, Web Vitals field data (CrUX/RUM), and Next.js bundle sizes (`next build` / `@next/bundle-analyzer`) have NOT been measured yet.** Zero performance scores are fabricated in this document.

## 1. Server vs Client Components Audit

Source scan of non-test `.ts`/`.tsx` files in `frontend/src/` (**141 total**):

| Metric | Count | Share | Notes |
| --- | --- | --- | --- |
| Total non-test TS/TSX files | **141** | 100% | Excludes `__tests__/` |
| Files with `"use client"` | **99** | **70.2%** | High client JS boundary footprint |
| Total `page.tsx` routes | **23** | 100% | Every App Router page |
| Client `page.tsx` routes | **23** | **100%** | Including [candidates/[id]/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/candidates/%5Bid%5D/page.tsx#L1) |
| Server `layout.tsx` files | **2** | 100% | [layout.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/layout.tsx), [admin/layout.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/admin/layout.tsx) |
| `<Suspense>` boundaries | **3** | — | `login/page.tsx:195`, `matching/page.tsx:833`, `settings/page.tsx:92` |
| `next/dynamic` / `React.lazy` calls | **0** | — | No lazy splitting for dialogs, drawers, PDF previews, or charts |

### Largest Client Hotspots (Lines of Code)

| Lines | File | Risk |
| --- | --- | --- |
| 899 | [assistant/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/assistant/page.tsx) | Entire 3-pane AI console + streaming + RAG status + mobile sheets eagerly loaded |
| 837 | [matching/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/matching/page.tsx) | Filters, weights editor, ranked list, detail drawer, comparison dialog in one bundle |
| 748 | [job-form-sheet.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/jobs/job-form-sheet.tsx) | Heavy React Hook Form + Zod sheet bundled on `/jobs` initial load |
| 689 | [admin/users/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/admin/users/page.tsx) | Table, filters, edit drawer, and confirmation dialogs eagerly bundled |
| 669 | [resume-library-table.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/resumes/resume-library-table.tsx) | Table + mobile card list + inline preview dialog trigger |
| 620 | [resume-uploader.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/resumes/resume-uploader.tsx) | Dropzone, validation, batch queue, dialog |
| 604 | [evaluations/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/evaluations/page.tsx) | Charts, run table, detail sheet, observability table |
| 580 | [interviews/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/interviews/page.tsx) | Calendar grid + table + form dialog eagerly bundled |

## 2. Dependencies & Bundle Hygiene

From [package.json](file:///d:/project/HirePilot%20AI/frontend/package.json#L14-L30):

- **Unused runtime dependencies:** **0 found.** Every listed dependency is imported in `frontend/src/` (`react-dom` is required by Next.js/React 19).
- **Duplicate libraries:** **0 found.** No competing icon/form/CSS/state libraries.
- **Lightweight charting choice (positive):** **0 heavy charting libraries** (`recharts`, `chart.js`, `echarts`, `d3` are NOT installed). Charts in `pipeline-chart.tsx`, `matching-activity-charts.tsx`, `admin-charts.tsx`, and `eval-charts.tsx` are pure HTML/CSS/Motion bars.
- **Heaviest client dependencies (estimated impact, unmeasured):**
  - `motion` (`^15.0.3`, imported in **16 files** including `candidates/[id]/page.tsx`) — consider `LazyMotion` (`domAnimation`) instead of full `motion` import to shrink JS payload.
  - `radix-ui` (`^1.9.1`, **13 imports**) — unified Radix package; verify tree-shaking during bundle analysis.
  - `@supabase/supabase-js` + `@supabase/ssr` + `@tanstack/react-query` + `react-hook-form` + `zod` (`v4`) — loaded in client bundles via `WorkspaceProvider` / `Providers` ([providers.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/providers.tsx)).
  - `lucide-react` (`^1.94.0`, **84+ files**) — Next.js optimizes named imports automatically, verify no barrel imports (`import *`).
- **Bundle analyzer status:** **`@next/bundle-analyzer` is NOT installed** (`false` in `devDependencies`). No `.next/analyze` output exists.

## 3. Fonts, Images & Embedded Media

- **Fonts (`next/font/google`):** Good setup. `Inter` and `JetBrains_Mono` use `subsets: ["latin"]` and `display: "swap"` ([layout.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/layout.tsx#L7-L17)). Minor duplication: re-instantiated in [global-error.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/global-error.tsx#L6-L16) (only loaded on fatal error).
- **Images (`next/image` / `<img>`):** **0 occurrences** of `next/image` or `<img>` across `frontend/src/`. No `frontend/public/` directory exists. Only [icon.svg](file:///d:/project/HirePilot%20AI/frontend/src/app/icon.svg) is present. For future marketing/OG pages, use `next/image` with explicit dimensions, `priority` only on above-the-fold hero media, and AVIF/WebP formats.
- **PDF `<iframe>` embeds:** [candidate-resume-preview.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/candidates/candidate-resume-preview.tsx#L425) and [resume-preview-dialog.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/resumes/resume-preview-dialog.tsx#L197) embed signed PDF URLs directly. Keep `loading="lazy"` or gate mounting strictly to the active tab/open dialog (currently gated).

## 4. Caching, Fetching & Hydration Patterns

- **100% client-side data fetching:** All domain data is fetched after hydration via `@tanstack/react-query` (`useQuery`) inside `"use client"` pages — zero Server Component `fetch()`, zero RSC streaming, zero SSR prefetch/dehydration (`HydrationBoundary`).
- **Global query defaults** ([providers.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/providers.tsx#L16-L20)): `staleTime: 30_000`, `retry: 1`, `refetchOnWindowFocus: false`.
- **Per-query overrides:** Most lists use `staleTime: 10_000–20_000` (e.g., `approvals: 10s`, `matching: 10s`, `candidates/jobs/resumes/admin: 15s`); picker queries use `60_000`; `candidate-resume-preview` signed URL uses `180_000`; `resume-preview-dialog` signed URL uses `staleTime: 0, gcTime: 0` (forces fresh fetch every open).
- **Duplicate/waterfall risk:** `AppShell` ([app-shell.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/layout/app-shell.tsx#L21)) fetches `useDashboardOverview` on *every* authenticated route solely for the sidebar `pending_approvals` badge and header notification popover — triggering a full overview payload query even on `/candidates`, `/jobs`, `/resumes`, `/settings` after `workspace.authLoading` and `workspace.profileLoading` finish (**3-step waterfall: Auth -> Profile -> Overview + Page Data**).
- **No explicit HTTP cache headers (`cache` / `revalidate`)** in `frontend/src/` (expected for authenticated tenant APIs). `proxy.ts` runs Supabase `updateSession()` on all non-static routes ([proxy.ts](file:///d:/project/HirePilot%20AI/frontend/src/proxy.ts#L10-L13)).

## 5. Pagination & Virtualization Gaps

- **Server-side pagination present:** `candidates` (`pageSize: 20`), `jobs` (`20`), `resumes` (`20`), `admin/agent-logs` (`20`), `admin/organizations` (`20`), `admin/users` (`20`), `admin/audit-logs` (`25`).
- **Large fixed-limit fetches (no pagination/virtualization):**
  - [interviews/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/interviews/page.tsx#L120-L148): `pageSize: 100` for interviews, candidates, and jobs simultaneously on mount.
  - [matching/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/matching/page.tsx#L169-L176): `pageSize: 100` jobs/matches.
  - [assistant/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/assistant/page.tsx#L221-L242): `pageSize: 50` candidates + jobs loaded on mount even before opening context pickers.
  - [approvals/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/approvals/page.tsx#L93): `pageSize: 50`.
  - [evaluations/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/evaluations/page.tsx#L104-L120): `pageSize: 30`.
- **Virtualization:** **None** (`@tanstack/react-virtual` / `react-window` absent). Unbounded lists at risk for large orgs: `chat-message-list.tsx`, `conversation-sidebar.tsx`, `ranked-matches-list.tsx` (up to 100 rows with rubric expansions).

## 6. Core Web Vitals Risks (Predicted from Static Audit)

| Metric | Risk Level | Concrete Cause |
| --- | --- | --- |
| **LCP** | **Medium–High** | All 23 routes are `"use client"` with an auth/profile loading skeleton waterfall before rendering real content (`LoadingSkeleton` -> auth -> profile -> API query). Unauthenticated `/` renders `EmptyState` only after `workspace.authLoading` resolves in JS. |
| **INP** | **Medium** | Zero `next/dynamic` splitting; large pages (`899`/`837` lines) + `motion` animations across rows/cards + synchronous filtering/sorting inside large client trees (`matching/page.tsx`). |
| **CLS** | **Low–Medium** | `next/font/google` with `display: "swap"` may cause minor font-swap shift on first paint; `AppShell` conditionally injects configuration/onboarding banners above `<main>` content after client auth resolves ([app-shell.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/layout/app-shell.tsx#L51-L110)). |
| **TTFB** | **Low (static) / Medium (middleware)** | `proxy.ts` invokes Supabase `updateSession()` on every matched route request, adding network round-trip latency before SSR response when Supabase auth cookies exist or refresh. |

## 7. Baseline Lighthouse & Bundle Measurement Plan (Not Yet Run)

1. Install/run `@next/bundle-analyzer` temporarily (`ANALYZE=true npm run build`) or inspect `.next/standalone` chunk sizes after `npm run build`.
2. Run production server locally (`npm run build && npm run start`) against a clean test environment (no dev overlay).
3. Run Lighthouse CI / Chrome DevTools Lighthouse (Mobile & Desktop presets, 3 runs median) on:
   - Public routes: `/` (future landing page), `/login`, `/signup`
   - Authenticated routes (with seeded tenant): `/dashboard`, `/candidates`, `/candidates/[id]`, `/jobs`, `/matching`, `/assistant`, `/interviews`, `/approvals`, `/evaluations`, `/admin`
4. Record actual `LCP`, `INP` (via Playwright / web-vitals), `CLS`, `TTFB`, `FCP`, `TBT`, and total JS KB per route before making optimization claims.

### High-Impact Performance Optimizations (Next Phase)

1. Convert public routes (`/`, marketing pages, auth shells) to **Server Components** with minimal client islands.
2. Replace `AppShell`'s full `useDashboardOverview` call with a lightweight `/counts` or badge endpoint (or share cache only on dashboard).
3. Lazy-load heavy dialogs/drawers/pickers (`CandidateComparisonDialog`, `JobFormSheet`, `ResumePreviewDialog`, `EvalRunDetailSheet`) with `next/dynamic` (`ssr: false` where client-only).
4. Switch `motion` imports to `<LazyMotion features={domAnimation}>` + `m.*` components.
5. Add virtualized scrolling (`@tanstack/react-virtual`) if chat transcripts or ranked match lists exceed ~50 items, and replace `pageSize: 100` eager picker fetches with async server-side search.
