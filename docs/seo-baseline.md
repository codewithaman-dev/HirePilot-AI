# HirePilot AI — SEO, Metadata & GEO/AEO Baseline

> **Audit type:** Static code inspection of `frontend/src/app/`. **Live crawl / Search Console / Rich Results tests have NOT been run.**

## 1. Current Next.js Metadata API Usage

Only **2 files** define `metadata` across the entire App Router (`generateMetadata`: **0 occurrences**):

| File | Defined Fields | Missing Fields |
| --- | --- | --- |
| [layout.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/layout.tsx#L19-L36) | `title` (`default` + `%s \| HirePilot AI`), `description`, `openGraph.{title,description,type}`, `robots: { index: true, follow: false }` | `metadataBase`, `alternates.canonical`, `openGraph.{url,siteName,locale,images}`, `twitter` card, `keywords` (optional), `icons`/`manifest` |
| [admin/layout.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/admin/layout.tsx#L4-L12) | `title: "Super Admin"`, `description`, `robots: { index: false, follow: false }` | Inherits missing `metadataBase` (expected for private route) |

- **No per-page metadata** on any of the 21 non-admin workspace/auth pages — because **23/23 `page.tsx` files are `"use client"`**, they cannot export `metadata` or `generateMetadata` directly without server wrapper layouts/pages!
- Consequently, `/login`, `/signup`, `/candidates`, `/jobs`, `/matching`, `/assistant`, `/interviews`, `/approvals`, `/evaluations`, `/settings` all share the identical root title `"HirePilot AI — Enterprise Recruitment & Talent Operations"` and description.

## 2. Crawling, Indexing & Private Route Protection (`robots.ts`, `sitemap.ts`)

| Artifact | Status | Evidence / Risk |
| --- | --- | --- |
| `robots.ts` | **EXISTS (flawed)** | [robots.ts](file:///d:/project/HirePilot%20AI/frontend/src/app/robots.ts#L1-L28): allows `["/login", "/signup", "/forgot-password"]`; disallows `/api/`, `/auth/`, `/onboarding`, `/reset-password`, `/candidates`, `/resumes`, `/jobs`, `/matching`, `/assistant`, `/interviews`, `/approvals`, `/evaluations`, `/settings`, `/admin`. **Missing:** `sitemap:` directive, explicit allow/policy for `/` and future public marketing routes. |
| `sitemap.ts` / `sitemap.xml` | **MISSING** | No `frontend/src/app/sitemap.ts` or static `sitemap.xml`. |
| **CRITICAL `noindex` leak** | **FAIL** | Root [layout.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/layout.tsx#L32-L35) sets `robots: { index: true, follow: false }`. Only [admin/layout.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/admin/layout.tsx#L8-L11) overrides to `noindex, nofollow`. **All workspace & auth routes** (`/candidates`, `/candidates/[id]`, `/resumes`, `/jobs`, `/matching`, `/assistant`, `/interviews`, `/approvals`, `/evaluations`, `/settings`, `/onboarding`, `/reset-password`) inherit `<meta name="robots" content="index, nofollow">`! Relying solely on `robots.txt` `disallow` does NOT guarantee de-indexing of linked URLs — Google still recommends `noindex` meta/header for private app routes. |
| `X-Robots-Tag` header | **MISSING** | [next.config.ts](file:///d:/project/HirePilot%20AI/frontend/next.config.ts#L3-L9) sets security headers (`nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy`, `X-DNS-Prefetch-Control`), no `X-Robots-Tag: noindex, nofollow` on private prefixes. |
| Auth pages indexing policy | **WARN** | `robots.ts:8` explicitly allows `/login`, `/signup`, `/forgot-password`. For B2B SaaS, typically set `robots: { index: false, follow: false }` on auth flows (or keep only `/login` & `/signup` intentionally indexed once a public marketing site exists). |
| Canonical URLs | **MISSING** | No `metadataBase` and no `alternates.canonical` anywhere. |
| OpenGraph / Twitter cards | **INCOMPLETE** | Root `openGraph` has no `images`, `url`, or `siteName`. No `opengraph-image.tsx` / `twitter-image.tsx`, no `twitter` metadata object. |
| Structured Data (JSON-LD) | **MISSING** | 0 occurrences of `application/ld+json`. Missing `Organization`, `SoftwareApplication`, and `FAQPage` schemas for public marketing pages. |
| `llms.txt` (GEO / AEO) | **MISSING** | No `frontend/public/llms.txt` (or `frontend/public/` directory at all). Low priority until public marketing/docs/pricing pages exist. |

## 3. Semantic HTML, Headings & Accessibility Signals

- **Language attribute:** `<html lang="en">` set correctly in [layout.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/layout.tsx#L44) and [global-error.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/global-error.tsx#L26).
- **Landmarks:** `<header>`, `<aside>`, `<nav aria-label="...">`, `<main id="main-content" tabIndex={-1}>` are properly used in [app-shell.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/layout/app-shell.tsx#L49), [app-sidebar.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/layout/app-sidebar.tsx#L48), [top-nav.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/layout/top-nav.tsx#L121), and [admin-shell.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/admin/admin-shell.tsx#L256).
- **Skip link:** Present in both `app-shell.tsx:30-35` and `admin-shell.tsx:179-184`.
- **`<h1>` audit across all 23 `page.tsx` routes:**
  - **22 / 23 routes** render an `<h1>` (directly on the page or inside `AdminShell`, `AuthCardShell`, or `CandidateProfileHeader` — [candidate-profile-header.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/candidates/candidate-profile-header.tsx#L118)).
  - **1 gap — `/` ([page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/page.tsx#L50-L152)):** Renders `<h1>` only inside `WelcomeHeader` (authenticated state). When unconfigured, unauthenticated, or awaiting onboarding, `/` renders `EmptyState` ([empty-state.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/shared/empty-state.tsx#L44)) which uses `<h2>` — leaving **`/` with NO `<h1>`** for crawlers and screen readers!
  - **Minor heading quirk:** `TopNav` renders the current module name as `<p>` ([top-nav.tsx](file:///d:/project/HirePilot%20AI/frontend/src/components/layout/top-nav.tsx#L134)), which is good (avoids duplicate `<h1>`). Some admin panels jump from `<h1>` (in `AdminShell`) straight to `<h3>` or use `text-xs font-semibold` `<h2>` ([admin/users/page.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/admin/users/page.tsx#L511)).
- **Images & `alt` text:** No `<img>` or `next/image` tags exist anywhere yet. All decorative `lucide-react` icons reviewed mostly carry `aria-hidden="true"` (good). Brand favicon exists at [icon.svg](file:///d:/project/HirePilot%20AI/frontend/src/app/icon.svg) (SVG, no `apple-touch-icon` / PNG fallback).
- **Client-side rendering SEO impact:** Because all 23 pages are `"use client"` and auth-gated via client context (`useWorkspace`), initial HTML returned for `/` is a skeleton loader (`LoadingSkeleton`) — crawlers without JS execution see almost zero indexable content!

## 4. Prioritized SEO & GEO/AEO Gaps

| Priority | Gap | Recommended Fix |
| --- | --- | --- |
| **P0** | Private/auth routes inherit `robots: index: true` from [layout.tsx](file:///d:/project/HirePilot%20AI/frontend/src/app/layout.tsx#L32-L35) | Flip root or route-group `(app)` / `(admin)` / `(auth)` layouts to `robots: { index: false, follow: false }` AND add `X-Robots-Tag: noindex, nofollow` in `next.config.ts` headers for private prefixes; only opt `(marketing)` routes into `index: true, follow: true`. |
| **P0** | No public SSR marketing landing page at `/` (currently client-rendered auth-gated skeleton with no `<h1>`) | Split route groups: `(marketing)/` for public indexable Server Component pages (`/`, `/features`, `/solutions`, `/pricing`, `/security`, `/about`, `/contact`, `/faq`, `/privacy`, `/terms`) and `(app)/` for `/dashboard` + workspace routes. |
| **P1** | Missing `metadataBase`, `alternates.canonical`, unique per-route `<title>` / `description`, `openGraph.images`, `twitter` cards | Add `metadataBase: new URL(NEXT_PUBLIC_SITE_URL)` in root layout, unique server `metadata` per public & app layout, and dynamic `opengraph-image.tsx` (1200×630). |
| **P1** | Missing `sitemap.ts` and `robots.ts` `sitemap` link | Add `frontend/src/app/sitemap.ts` listing public marketing routes ONLY (never private/tenant/auth URLs) and reference it from `robots.ts`. |
| **P1** | Missing `<h1>` on `/` unauthenticated/onboarding states | Render semantic `<h1>` via `EmptyState` `headingAs="h1"` or a proper public landing hero. |
| **P2** | Missing JSON-LD structured data | Add `Organization`, `SoftwareApplication`, and `FAQPage` JSON-LD on public marketing Server Component pages (safely serialized). |
| **P2** | Missing `llms.txt` (GEO/AEO) | Add `frontend/public/llms.txt` summarizing HirePilot AI's public product, security/RLS/HITL model, and canonical marketing URLs once those pages ship. |
| **P2** | Missing PNG/Apple touch icons & `manifest.ts` | Keep [icon.svg](file:///d:/project/HirePilot%20AI/frontend/src/app/icon.svg) and add `apple-icon.png` (180×180) + `manifest.ts`. |
