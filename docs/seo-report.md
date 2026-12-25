# HirePilot AI — Technical SEO & Metadata Report

> **Status**: Post-Phase 10 verified (`next build` 41/41 + live Playwright Chromium check). No fabricated rankings, traffic numbers, or Lighthouse/Search Console scores.

---

## 1. Before vs. After Summary

| Area | Baseline (Phase 1 Audit) | After Redesign (Verified) |
| --- | --- | --- |
| Root `robots` default (`src/app/layout.tsx`) | **P0 Leak**: `index: true, follow: false` inherited by all private/auth routes except `/admin` | **Fixed**: Default `robots: { index: false, follow: false }`; overridden to `index: true, follow: true` only inside `src/app/(marketing)/layout.tsx` |
| HTTP `X-Robots-Tag` header (`next.config.ts`) | None | `X-Robots-Tag: noindex, nofollow` verified live on **9/9** private/auth/admin routes (`/dashboard`, `/candidates`, `/jobs`, `/jobs/[id]`, `/settings`, `/admin`, `/login`, `/signup`, `/verify-email`); absent on all 10 public marketing routes |
| Public marketing pages | 0 (`/` was protected Recruiter Overview) | **10** Server Component pages under `src/app/(marketing)/` (`/`, `/features`, `/solutions`, `/pricing`, `/security`, `/about`, `/faq`, `/privacy`, `/terms`, `/contact`) |
| Duplicate `/` `<title>` | Template appended `\| HirePilot AI` twice after initial Phase 5 | **Fixed**: `title: { absolute: "HirePilot AI — Structured Hiring with Explainable AI & Human Sign-off" }` verified live |
| `metadataBase`, canonical URLs & Twitter cards | Missing | Added `metadataBase` (`NEXT_PUBLIC_SITE_URL` fallback `https://hirepilot.ai`), per-page unique titles/descriptions, canonical URLs, OpenGraph & Twitter metadata |
| `robots.txt` (`src/app/robots.ts`) | Did not disallow `/`; no sitemap link | Allows public marketing routes, disallows all private/auth/admin/API routes, links `sitemap.xml` (HTTP 200 live) |
| `sitemap.xml` (`src/app/sitemap.ts`) | Missing | Emits **10 public marketing URLs only** — zero private/auth routes (HTTP 200 live) |
| `manifest.webmanifest` (`src/app/manifest.ts`) | Missing | Valid Next.js web app manifest (HTTP 200 live) |
| OpenGraph Image (`src/app/opengraph-image.tsx`) | Missing | `1200×630` `ImageResponse` card with zero external font fetches (HTTP 200 live) |
| Structured Data (JSON-LD) | Missing | XSS-escaped `<JsonLd>` (`<`, `>`, `&`, U+2028/U+2029 escaped): `Organization` + `WebSite` + `SoftwareApplication` on `/`, `FAQPage` on `/faq` |
| GEO / AEO (`frontend/public/llms.txt`) | Missing | Concise factual product summary + canonical public links (HTTP 200 live) |
| Heading hierarchy (`<h1>`) | Missing `<h1>` on unauth/unconfigured/onboarding `/` states | Single `<h1>` verified live across all **15/15** tested public + auth routes; `EmptyState headingAs="h1"` on workspace fallbacks |
| Route alias redirects | None | 3 permanent `308` redirects: `/register`→`/signup`, `/resume-library`→`/resumes`, `/ai-assistant`→`/assistant` (verified live) |

---

## 2. Verified Live SEO Test Results

- `frontend/src/lib/__tests__/seo_noindex.test.ts` — passing (private/auth defaults & headers)
- `frontend/src/lib/__tests__/seo_public.test.ts` — **6/6 passed** (`robots.ts`, `sitemap.ts`, 10 marketing metadata exports incl. `title.absolute`)
- Live Playwright check against `next start` (port `3102`):
  - **10/10** public marketing routes: HTTP `200`, no `X-Robots-Tag`, `robots=index, follow`, canonical present, single `<h1>`
  - **9/9** private/auth routes: `X-Robots-Tag: noindex, nofollow`
  - **5/5** SEO endpoints (`/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/manifest.webmanifest`, `/opengraph-image`): HTTP `200`
  - **3/3** alias redirects: HTTP `308`

---

## 3. Post-Deploy Follow-Ups

- Set `NEXT_PUBLIC_SITE_URL` in production to the final canonical domain (currently falls back to `https://hirepilot.ai`).
- Verify `sitemap.xml` ingestion, indexing coverage, and real Core Web Vitals field data in Google Search Console post-launch (not available before deployment).
- Replace draft `/privacy` and `/terms` copy and configure a real `/contact` endpoint prior to public launch.


---

## Final Technical SEO & Performance Re-Audit (2026-12-26)

### Live Technical SEO Crawler (`14` Public + `17` Private + `16` Internal Links + `3` Redirects + `5` Assets)
**Before fixes:** **`20` issues** found:
- `og:image` / `twitter:image` missing on all `14` public routes (child `openGraph` objects shallow-overrode root metadata and dropped auto-attached `/opengraph-image`).
- `/features` description `175` chars & `/security` description `192` chars (over snippet limit).
- 3× `/blog/[slug]` `<title>` lengths `99`, `106`, `103` chars (truncated in SERPs).
- `/faq` heading jump `h1 → h3` (Radix `AccordionTrigger` renders `<h3>`).

**Fixes applied:**
- Added explicit `images: ["/opengraph-image"]` + `twitter: { card: "summary_large_image", images: ["/opengraph-image"] }` to root `layout.tsx` and all `14` public `(marketing)` pages/generators.
- Trimmed `/features` (`144` chars) and `/security` (`135` chars) descriptions.
- Added concise `seoTitle` to `src/lib/blog-content.ts` (`44–52` chars rendered `<title>`).
- Added `<h2 className="sr-only">Questions and answers</h2>` on `/faq` (`h1 → h2 → h3`).

**After fixes (re-run on `next start`):**
- **`PUBLIC_AUDITED=14 PRIVATE_AUDITED=17 INTERNAL_LINKS=16 BROKEN=0 ISSUES=0`**
- **Duplicate titles:** `0` | **Duplicate descriptions:** `0` | **Invalid JSON-LD:** `0` | **Missing alt:** `0` | **Heading jumps:** `0`
- **Private route `X-Robots-Tag: noindex, nofollow`:** `17/17` | **Legacy `308` redirects:** `3/3` | **Assets (`/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/manifest.webmanifest`, `/opengraph-image`):** `5/5` HTTP `200`

### Performance / Lighthouse & CWV Status
- **Desktop (measured local `next start`):** **`100/100/100/100`** on `/`, `/features`, `/pricing`, `/blog`, `/contact` (LCP `0.2–0.3s`, TBT `20–60ms`, CLS `0–0.008`); `/login` **`100/100/100/63`** *(SEO `63` = intentional `noindex`)*.
- **Mobile (measured local `next start`):** `/` **Perf `94`**, A11Y **`100`**, BP **`100`**, SEO **`100`** (LCP `0.9s`, TBT `300ms`, CLS `0`); `/features` `86`, `/pricing` `89`, `/blog` `87`, `/contact` `81` (all `100` A11Y/BP/SEO); `/login` `69` single-run outlier / A11Y **`100`**.
- **Bundle:** `97` JS chunks (`3,437.2 KB` raw / `1,026.6 KB` gzip), `2` CSS chunks (`89.9 KB` raw / `16.9 KB` gzip). Route-split `Providers` removed React Query/Motion/Tooltip/Supabase from public marketing pages.
- **Not measured:** Real-user field CWV (**INP**, field **LCP/CLS/TTFB** via CrUX/Search Console) and authenticated workspace Lighthouse (require deployment + live staging creds).

### Release-Readiness Verdict: **READY WITH PRE-LAUNCH CHECKLIST**
Public SEO, accessibility, metadata, redirects, private `noindex`, and desktop/mobile lab scores are verified clean. Remaining pre-launch items: set production `NEXT_PUBLIC_SITE_URL`, replace draft `/privacy` & `/terms` copy, apply migration `011_contact_submissions.sql` on target DB, configure edge CSP/HSTS + shared rate-limit store if multi-worker, run `npm run test:e2e:auth` against staging, and re-check `/login` mobile Perf + Search Console CWV post-deploy.
