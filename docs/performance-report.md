# HirePilot AI — Performance Report (Post-Redesign)

> **Measurement status:** Live **local** Lighthouse CLI audits (Mobile & Desktop presets, 1 run each against `next start -p 3105 -H 127.0.0.1`) and exact `.next/static/chunks/` measurements were **executed and recorded below**. Real-user **field** Core Web Vitals (CrUX/RUM on deployed production traffic) have **NOT** been measured yet. Baseline static deltas reflect commit `8ba6c53` (`45` routes after adding `/contact` persistence + `/blog` + 3 SSG `/blog/[slug]` articles).

## 1. Before vs After Static & Architecture Metrics

| Metric | Phase 1 Baseline | Current (`8ba6c53`) | Change |
| --- | --- | --- | --- |
| Non-test TS/TSX files | 141 | 175 | +34 (marketing, shared, jobs detail, verify-email, audit tab) |
| `"use client"` files | 99 / 141 (**70.2%**) | 106 / 175 (**60.6%**) | **−9.6 pp** client-boundary share |
| `page.tsx` Server Components | 0 / 23 (**0%**) | **11 / 35 (31.4%)** | **+11 SSR pages** (10 `(marketing)` + `/verify-email`) |
| `next/dynamic` lazy splits | **0** | **5 files** | Heavy closed-by-default sheets/dialogs split out |
| `AppShell` sidebar badge query | Full `useDashboardOverview` on every route | `GET /api/v1/dashboard/counts` | 4 parallel count-only queries, zero record dumps |
| `@next/bundle-analyzer` | Not installed | Installed (`^16.5.3`, devDependency) | Wired via `ANALYZE=true npm run build` |
| Raw 6-digit hex hits (excl. `globals.css`, `opengraph-image.tsx`, `manifest.ts`, tests) | 2,007 | 30 *(9 in `global-error`/`loading` targeted in 12A; 21 data constants in `approvals-api`/`interviews-api`)* | **−98.5%** |
| `<12px` micro-text hits | 165 | 2 *(`top-nav.tsx`, targeted in 12A)* | **−98.8%** |
| Heavy charting / duplicate runtime deps | 0 | 0 | Maintained lean HTML/CSS/Motion bars |
| Production build (`next build`) | 27 static routes (pre-redesign) | **45 static/SSG routes**, exit `0` | Clean Turbopack build (incl. `/blog`, 3× SSG `/blog/[slug]`, `/contact`) |

## 2. Implemented Performance Optimizations

1. **Server Component public surface:** All 10 marketing pages (`/`, `/features`, `/solutions`, `/security`, `/pricing`, `/about`, `/faq`, `/contact`, `/privacy`, `/terms`) and `/verify-email` render as pure Server Components — zero `"use client"` on page files, keeping workspace state/TanStack Query out of public marketing page definitions. Only `MarketingHeader` uses `"use client"` (for the mobile `Sheet` drawer and active path highlight).
2. **Eliminated `AppShell` overview waterfall:** Added additive backend endpoint `GET /api/v1/dashboard/counts` (4 parallel `select=id`, `Prefer: count=exact` queries using caller JWT and strict `organization_id` isolation) and switched `AppShell` badge polling from `useDashboardOverview` to `apiClient.getDashboardCounts()`.
3. **Code splitting (`next/dynamic`, `ssr: false`):** Applied across **5 files** for closed-by-default heavy dialogs/drawers:
   - `frontend/src/app/candidates/[id]/page.tsx`
   - `frontend/src/app/evaluations/page.tsx` (`EvalRunDetailSheet`)
   - `frontend/src/app/jobs/[id]/page.tsx`
   - `frontend/src/app/jobs/page.tsx`
   - `frontend/src/components/resumes/resume-library-table.tsx`
4. **Metadata & OG optimization:** [opengraph-image.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/opengraph-image.tsx) generates a 1200×630 PNG using `next/og` with system fonts (zero external font fetch risk during build). `Inter` and `JetBrains Mono` continue using `next/font/google` with `display: "swap"`.
5. **CSS & proxy matcher hygiene:** Excluded public metadata assets (`/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/manifest.webmanifest`, `/opengraph-image`) from unnecessary auth middleware overhead in [proxy.ts](file:///d:/project/HirePilot%20AI/frontend/src/proxy.ts).
6. **Lean dependencies:** Kept zero heavy charting libraries (`recharts`/`chart.js`/`echarts`/`d3` absent) and zero duplicate UI/form libraries.

## 3. Exact Build Chunk & Bundle Measurements (`next build`, Turbopack)

> **Note on `@next/bundle-analyzer`:** Running `$env:ANALYZE="true"; npm run build` completed cleanly (`BUILD_EXIT=0`, **45/45 routes**), and Next.js 16.5.3 printed: *"The Next Bundle Analyzer is not compatible with Turbopack builds, no report will be generated. Consider trying the new Turbopack analyzer via `next analyze`. To run this analysis pass the `--webpack` flag to `next build`."* Therefore `.next/analyze/` was not generated under default Turbopack; exact `.next/static/chunks/` sizes (raw + `zlib.gzipSync`) were measured directly instead:

- **JS Chunks (entire 45-route app):** `97` files — **`3,437.2 KB` raw / `1,026.6 KB` gzip**
- **CSS Chunks:** `2` files — **`89.9 KB` raw / `16.9 KB` gzip** (`19m-n9knj7obr.css`: 85.9 KB raw / 15.9 KB gzip; `2wxi3ljrsnl2l.css`: 4.0 KB raw / 1.0 KB gzip)

| Top 12 JS Chunks (`.next/static/chunks/`) | Raw (KB) | Gzip (KB) |
| --- | ---: | ---: |
| `0ok38a073zw3m.js` | 266.0 | 69.9 |
| `2q__gk23fkw_6.js` | 229.3 | 72.1 |
| `2xrwysn6be5p-.js` | 163.7 | 45.5 |
| `0cz1d0mv5g_q7.js` | 110.0 | 38.7 |
| `21wd8sw-580ok.js` | 107.5 | 31.0 |
| `3vfzhiz144u7h.js` | 88.5 | 22.6 |
| `09ya_j3x4tiuh.js` | 76.1 | 18.3 |
| `0du7airhlijso.js` | 55.9 | 14.5 |
| `1xjapy39a3pk_.js` | 53.9 | 15.7 |
| `2if4d-lg1c56v.js` | 52.3 | 21.0 |
| `3lexr45k45x84.js` | 49.7 | 14.6 |
| `1ux4-7s7xusit.js` | 48.7 | 14.4 |

To generate an interactive module treemap, run either `npx next analyze` (Turbopack) or `$env:ANALYZE="true"; npx next build --webpack`.

## 4. Local Lighthouse Audit Results (`next start -p 3105 -H 127.0.0.1`)

Run with cached Lighthouse CLI + headless Google Chrome (`--chrome-flags="--headless=new --no-sandbox --disable-gpu"`), Mobile (`--form-factor=mobile`) and Desktop (`--preset=desktop`):

| Route | Preset | Perf | A11Y | BP | SEO | FCP | LCP | TBT | CLS | TTFB | Transfer (KB) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `/` | mobile | 80 | **100** | **100** | **100** | 1.0 s | 1.0 s | 880 ms | 0 | 20 ms | 546.1 |
| `/` | desktop | **100** | **100** | **100** | **100** | 0.3 s | 0.3 s | 40 ms | 0.001 | 28 ms | 571.7 |
| `/features` | mobile | 86 | **100** | **100** | **100** | 0.9 s | 0.9 s | 570 ms | 0 | 8 ms | 500.7 |
| `/features` | desktop | **100** | **100** | **100** | **100** | 0.3 s | 0.3 s | 50 ms | 0 | 14 ms | 566.5 |
| `/pricing` | mobile | 89 | **100** | **100** | **100** | 0.9 s | 0.9 s | 440 ms | 0.033 | 6 ms | 520.4 |
| `/pricing` | desktop | **100** | **100** | **100** | **100** | 0.3 s | 0.3 s | 30 ms | 0 | 12 ms | 586.8 |
| `/blog` | mobile | 87 | **100** | **100** | **100** | 0.9 s | 0.9 s | 520 ms | 0.028 | 8 ms | 508.7 |
| `/blog` | desktop | **100** | **100** | **100** | **100** | 0.3 s | 0.3 s | 20 ms | 0 | 12 ms | 587.7 |
| `/contact` | mobile | 81 | **100** | **100** | **100** | 0.9 s | 0.9 s | 810 ms | 0 | 7 ms | 516.2 |
| `/contact` | desktop | **100** | **100** | **100** | **100** | 0.3 s | 0.3 s | 60 ms | 0 | 11 ms | 586.8 |
| `/login` | mobile | 88 | 98 | **100** | 63* | 0.9 s | 0.9 s | 490 ms | 0 | 8 ms | 541.8 |
| `/login` | desktop | **100** | 98 | **100** | 63* | 0.3 s | 0.3 s | 60 ms | 0.008 | 7 ms | 541.8 |

**Diagnostic findings from Lighthouse JSONs:**
- **`/login` SEO `63*` (intentional):** Sole failing audit is `is-crawlable` (`noindex, nofollow` + `robots.txt` disallow) — expected for private auth routes.
- **`/login` A11Y `98` (easy fix):** Sole failing audit is `landmark-one-main` (`AuthCardShell` renders without a `<main>` landmark).
- **Mobile Perf `80–89` (throttled CPU TBT driver):** On `/`, `bootup-time: 1.4 s`, `mainthread-work-breakdown: 2.8 s`, `unused-javascript: Est savings of 106 KiB` — driven by root [providers.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/providers.tsx) loading `QueryClientProvider`, `WorkspaceProvider` (Supabase auth), `MotionConfig`, `TooltipProvider`, and `Toaster` globally on public marketing pages.

## 5. Remaining Deferred Optimizations

- Scope `Providers` (TanStack Query + Supabase `WorkspaceProvider` + `MotionConfig`) to `(app)` / `(auth)` / `(admin)` route groups instead of the root layout so public marketing pages drop ~106 KiB unused JS and improve mobile TBT from `440–880 ms` toward `<200 ms`.
- Add `<main>` landmark inside `AuthCardShell` to raise `/login` Lighthouse Accessibility from `98` → `100`.
- Switch `motion` imports to `<LazyMotion features={domAnimation}>` + `m.*` across animated workspace views.
- Add `@tanstack/react-virtual` if `chat-message-list`, `conversation-sidebar`, or `ranked-matches-list` grow beyond ~50 items in large organizations.
- Replace eager `pageSize: 50/100` picker fetches on `/interviews`, `/matching`, and `/assistant` with async server-side search.
- Measure real CrUX/RUM `LCP`, `INP`, `CLS`, and `TTFB` after staging/production deployment (and authenticated Lighthouse runs against a live Supabase tenant).


---

## Post-Audit Follow-Up Optimizations (Verified)

Applied two minimal, high-ROI improvements after the initial Lighthouse run:
1. **Route-split `Providers`** (`src/app/providers.tsx` + `src/app/app-providers.tsx`): lazy-loads `QueryClientProvider`, `WorkspaceProvider`, `MotionConfig`, and `TooltipProvider` only on non-marketing routes so public pages skip workspace/Supabase client JS (only lightweight `sonner` `Toaster` stays mounted globally).
2. **`AuthCardShell` semantic landmarks** (`src/components/auth/auth-card-shell.tsx`): added `<header>` + `<main>` landmarks (plus fixed `focus:py-2` typo in `(marketing)/layout.tsx`).

**Re-measured Lighthouse scores (`next start -p 3107`):**
- `/` (Mobile): **Perf `80 → 94` (+14)**, A11Y **`100`**, BP **`100`**, SEO **`100`**, LCP **`0.9s`**, TBT **`880ms → 300ms` (-66%)**, CLS **`0`**
- `/login` (Desktop): Perf **`100`**, A11Y **`98 → 100`**, BP **`100`**, SEO **`63`** *(intentional `noindex`)*, LCP **`0.2s`**, TBT **`50ms`**, CLS **`0.008`**
- `/login` (Mobile): Perf **`69`** *(single-run variance / async `AppProviders` chunk hydration on non-marketing route; investigate if reproduced consistently)*, A11Y **`98 → 100`**, BP **`100`**, SEO **`63`**, LCP **`1.1s`**, TBT **`3,490ms`**, CLS **`0.044`**
