# HirePilot AI — Accessibility & Responsive Verification Report

> **Target Standard**: WCAG 2.2 AA & 10-viewport responsive matrix (`320×568` → `2560×1440`). Static + automated `axe-core` results below are strictly factual.

---

## 1. Before vs. After Remediation

| Issue (Phase 1 Audit) | Remediation Implemented | Status |
| --- | --- | --- |
| `badgeVariants.accent` contrast **4.17:1** (`#635BFF` on `#F1F0FF`, **FAIL** AA) | Updated to `#4338CA` on `#F1F0FF` (**7.02:1**, PASS AA) and standardized semantic badge pairs (`teal` `5.25:1`, `success` `5.13:1`, `warning` `5.20:1`, `error` `6.05:1`, `info` `6.16:1`) | Verified in `badge.tsx` + `StatusBadge` + unit test |
| **165** sub-`12px` text hits (`text-[10px]` / `text-[11px]`) | Bumped to `text-xs` (`12px` minimum floor) across all app, component, and marketing modules | **165 → 2** at Phase 10 gate (`top-nav.tsx:229,355`, targeted in parallel Phase 12A cleanup) |
| **67** compact mobile touch targets | Upgraded `Button`, `Input`, `Select`, `Tabs`, `PasswordInput` toggle (`w-11`), sidebar/drawer links (`h-11 md:h-9` / `min-h-11`), marketing header menu (`size-11`), and table pagination buttons (`h-10 md:h-8`) | Implemented & verified in RTL/Playwright |
| Missing mobile table/calendar fallbacks | Added `MobileCardList` (`md:hidden`) across `jobs`, `candidates`, `interviews`, `evaluations`, and all `/admin` tables; replaced `min-w-[680px]` calendar scroll with mobile agenda list (`md:hidden`); kept existing `resume-library-table.tsx` cards | Implemented & unit-tested |
| Multi-pane & modal responsive breaks | Fixed `candidate-comparison-dialog.tsx` inline 3-col grid → `grid-cols-1 md:grid-cols-2 lg:grid-cols-3`; moved `assistant/page.tsx` 3-pane inline layout to `2xl:` with drawer toggle below `2xl:` & reduced mobile min-height; moved `candidates/[id]/page.tsx` split layout to `xl:`; fixed `sheet.tsx` left drawer width (`w-[min(88vw,320px)]`) | Implemented & unit-tested |
| Single `<h1>` & semantic landmarks | Added `EmptyState headingAs="h1"` on workspace fallbacks, `PageHeader` breadcrumbs + `<h1>` on `/jobs/[id]`, single `<h1>` on all 10 marketing pages + `/verify-email` + `error.tsx` + `not-found.tsx`, skip links on marketing, workspace, and admin shells | **15/15** tested live routes pass |
| Reduced motion support | `<MotionConfig reducedMotion="user">` in `providers.tsx` + CSS `prefers-reduced-motion` guard in `globals.css` | Implemented |
| Keyboard/XSS-safe structured data & auth toggles | Native radix-ui accessible primitives (`Dialog`, `Sheet`, `Accordion`, `Select`, `Tabs`), `aria-current="page"` nav indicators, accessible labels on icon-only actions | Verified in RTL + axe-core |

---

## 2. Automated Verification Results

### 2.1 `axe-core` WCAG 2.0 / 2.1 / 2.2 A & AA (Live Chromium)

- **`frontend/e2e/smoke.spec.ts`**: **14 passed** (12.6s) — `/login` checked across all 10 viewports with **0** violations and **0** horizontal overflow.
- **Extended live Playwright sweep** (against `next start`, port `3102`):
  - **15/15 routes** (10 public marketing + 5 auth routes incl. `/verify-email`): **0** axe-core WCAG 2.0/2.1/2.2 A/AA violations, **1** `<h1>` per route, **0** console errors.
  - **40/40** 10-viewport horizontal overflow checks (`320×568`, `375×812`, `430×932`, `600×960`, `768×1024`, `1024×1366`, `1280×800`, `1440×900`, `1920×1080`, `2560×1440`) on `/`, `/pricing`, `/login`, and `/verify-email`: **0** overflows.

### 2.2 Contrast Ratio Reference (Recomputed Exact via sRGB Relative Luminance)

| Pair | Foreground / Background | Ratio | WCAG 2.2 AA |
| --- | --- | ---: | --- |
| Primary text on white | `#101828` / `#FFFFFF` | **17.75:1** | PASS |
| Muted text on white | `#667085` / `#FFFFFF` | **4.97:1** | PASS |
| White on accent button | `#FFFFFF` / `#635BFF` | **4.70:1** | PASS |
| Accent badge (fixed) | `#4338CA` / `#F1F0FF` | **7.02:1** | PASS |
| Teal badge | `#0F766E` / `#F0FDFA` | **5.25:1** | PASS |
| Success badge | `#027A48` / `#ECFDF3` | **5.13:1** | PASS |
| Warning badge | `#B54708` / `#FFFAEB` | **5.20:1** | PASS |
| Error badge | `#B42318` / `#FEF3F2` | **6.05:1** | PASS |
| Info badge | `#1D4ED8` / `#EFF6FF` | **6.16:1** | PASS |

---

## 3. Remaining Manual / Post-Deploy Checks

- **Authenticated live-org axe sweeps**: Workspace routes behind Supabase login (`/dashboard`, `/candidates/[id]`, `/jobs/[id]`, `/matching`, `/assistant`, `/interviews`, `/approvals`, `/evaluations`, `/settings`, `/admin/**`) should receive an authenticated Playwright + axe pass once test org credentials are wired.
- **Manual screen-reader & keyboard QA**: Full NVDA/VoiceOver walkthroughs (especially SSE assistant updates, PDF preview iframe fallback, calendar agenda, and multi-tab dialogs) remain recommended before commercial launch.
- **Phase 12A cleanup**: Removes the final 2 `text-[11px]` lines (`top-nav.tsx:229,355`).
