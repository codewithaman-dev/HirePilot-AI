# HirePilot AI — Final Design Critique & Visual Audit Report

> **Reviewer Mode:** Independent Principal Product Designer & Senior Frontend Engineer  
> **Date:** 2026-12-26 | **Method:** Real Playwright Chromium screenshots (`1440×900` Desktop & `375×812` Mobile) + `axe-core` WCAG 2.0/2.1/2.2 A/AA + DOM geometry checks (`overflow`, `h1`, `<main>`, `<12px` text, console errors).

---

## 1. Pages Reviewed vs. Not Visually Inspected

### Visually Inspected (Rendered Pixels + Automated Checks — `26/26` PASS, `0` Failures)
- **Public Marketing (`1440×900` & `375×812`):** `/`, `/features`, `/solutions`, `/pricing`, `/security`, `/blog`, `/blog/explainable-ai-candidate-matching`, `/contact`, `/about`, `/faq`
- **Authentication (`1440×900` & `375×812`):** `/login`, `/signup`, `/verify-email`
- Screenshots saved in artifacts directory: `critique_before/` & `critique_after/` (`home_desk.png`, `home_mob.png`, `pricing_desk.png`, `contact_desk.png`, `contact_mob.png`, `blog_desk.png`, `login_desk.png`, `login_mob.png`).

### **Not Visually Inspected as Authenticated UI (Explicit Honesty)**
Per critique rules, this application is **NOT claimed visually complete** for authenticated/unbuilt routes until inspected with a live staging account:
- **Protected Workspace (redirected to `/login` w/ `X-Robots-Tag: noindex, nofollow` when unauthenticated):** `/dashboard`, `/candidates`, `/candidates/[id]`, `/resumes`, `/jobs`, `/jobs/[id]`, `/matching`, `/assistant`, `/interviews`, `/approvals`, `/evaluations`, `/settings`, `/admin` *(code-level responsive/token fixes complete; live authenticated screenshot sweep ready via `npm run test:e2e:auth` once `E2E_TEST_*` creds are set)*.
- **Unimplemented Portals:** Candidate Portal & Client Portal *(spec only at `docs/specs/portals-and-billing-spec.md`)*.

---

## 2. 16-Point Design Quality Verdict (Inspected Routes)

| Dimension | Verdict | Notes |
| --- | --- | --- |
| Visual hierarchy / Typography / Spacing / Alignment | **Strong** | Crisp Inter scale, single `<h1>`, generous whitespace, aligned 3-col cards (`pricing`, `blog`) |
| Colour & Component consistency | **Strong** | `#101828` / `#F8FAFC` / `#635BFF` / `#14B8A6`; 0 raw hex sprawl; consistent `Layers` logo after fix |
| Anti-generic (`unslop`) | **Strong** | 0 purple gradients, 0 glassmorphism, 0 fake customer logos/metrics/ratings, 0 emoji nav |
| Navigation & Mobile responsiveness | **Strong** | 0 horizontal overflow across `1440×900` & `375×812`; touch-friendly mobile `Sheet` drawer |
| Accessibility | **Strong** | `0` axe-core WCAG 2.0/2.1/2.2 A/AA violations, `0` `<12px` fonts, `<main>` landmark on all routes |
| Empty / Loading / Error states | **Verified in code** | Honest `503` contact error state, Supabase unconfigured alert, `error.tsx` / `not-found.tsx` tokenized |
| Animation quality | **Restrained** | `prefers-reduced-motion` guarded; zero heavy decorative loops on public routes |
| Tables & Charts | **Code-audited only** | Not rendered unauthenticated; requires live staging screenshot pass |

---

## 3. Defects Found & Fixed (Before → After)

1. **Brand Logo Inconsistency (`auth-card-shell.tsx`):** Auth screens rendered a `ShieldCheck` teal icon (`size-9`) while `MarketingHeader`/`MarketingFooter` rendered a `Layers` icon (`size-8`). **Fixed:** unified to `Layers` (`size-4` inside `size-8`) across public & auth.
2. **Orphan Hero Trust Bullet Wrap (`(marketing)/page.tsx`):** On `1440px`, the 3rd Hero check bullet wrapped alone to a second centered row. **Fixed:** `lg:flex-nowrap lg:whitespace-nowrap` with `gap-x-5` puts all 3 on one crisp line while wrapping cleanly on mobile.
3. **Leaked Developer Copy on Public `/contact` (`contact/page.tsx`, `contact-form.tsx`):** Public UI exposed raw API path (`POST /api/v1/contact`), `service-role API`, and SQL filename `011_contact_submissions.sql`. **Fixed:** replaced with clean, honest commercial SaaS copy while keeping real `503`/network error handling (zero fake success).
4. **Tight Bottom Edge in `HeroPreview` Sidebar (`hero-preview.tsx`):** `Role: Recruiter` sat tight against the bottom edge. **Fixed:** added `pb-1.5` breathing room.

---

## 4. Verification Executed

- `npm run typecheck`: exit **`0`**
- `npm run lint`: exit **`0`**
- `npx vitest run`: **`26/26` files, `137/137` tests passed**
- `npm run build`: **`45/45` routes**, exit **`0`**
- Before & After Playwright Chromium (`capture_critique.mjs`): **`CAPTURED=26, FAILS=0`** (HTTP `200`, `overflow=0`, `h1=1`, `<main>=true`, `smallFonts=0`, `axeViolations=0`, `consoleErrors=0`), all protected routes redirect to `/login` with `X-Robots-Tag: noindex, nofollow`.

---

## 5. Remaining Issues / Next Steps

- Capture **authenticated screenshots** of all recruiter/org-admin/super-admin tables & charts using a staging Supabase account (`frontend/e2e/authenticated.spec.ts`).
- Apply `supabase/migrations/011_contact_submissions.sql` on target Supabase DB before enabling live `/contact` submissions.
- Re-profile `/login` Mobile Perf (`69` single-run outlier vs `88` earlier) on staging to rule out `AppProviders` chunk-hydration variance.
- Build Candidate Portal, Client Portal, and Stripe Billing only after approving `docs/specs/portals-and-billing-spec.md`.
- Replace draft `/privacy` & `/terms` copy and set final `NEXT_PUBLIC_SITE_URL` before production launch.
