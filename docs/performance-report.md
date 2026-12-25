# HirePilot AI — Performance Report (Post-Redesign)

> **Measurement honesty:** Live Lighthouse scores, CrUX/RUM field Core Web Vitals (`LCP`, `INP`, `CLS`, `TTFB`), and `.next` bundle-size charts were **NOT** collected in this session. Baseline comparisons below reflect exact static code audits, architecture changes, and build outputs verified directly against the repository (`baseline 8ba6c53` prior to Phase 12A cleanup of the last 9 non-API hexes and 2 `<12px` hits).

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
| Production build (`next build`) | 27 static routes (pre-redesign) | **41 static routes**, exit `0` | Clean Turbopack build |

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

## 3. Running Bundle Analysis & Lighthouse (Next Step / Post-Deploy)

Because live Lighthouse and bundle-treemap measurements were not captured inside this session, run the following against a production build with realistic test data:

```powershell
# 1. Inspect JS/CSS chunk sizes via @next/bundle-analyzer
cd frontend
$env:ANALYZE = "true"
npm run build

# 2. Run production server & Lighthouse (Mobile + Desktop presets, median of 3 runs)
Remove-Item Env:ANALYZE
npm run start -- -p 3000
# Test /, /features, /pricing, /login, and authenticated /dashboard, /candidates, /matching, /assistant
```

## 4. Remaining Deferred Optimizations

- Switch `motion` imports to `<LazyMotion features={domAnimation}>` + `m.*` across animated workspace views to further shrink client JS.
- Add `@tanstack/react-virtual` if `chat-message-list`, `conversation-sidebar`, or `ranked-matches-list` grow beyond ~50 items in large organizations.
- Replace eager `pageSize: 50/100` picker fetches on `/interviews`, `/matching`, and `/assistant` with async server-side search.
- Measure real CrUX/RUM `LCP`, `INP`, `CLS`, and `TTFB` after staging/production deployment.
