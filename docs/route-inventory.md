# HirePilot AI — Final Route, Backend, Auth & Test Inventory

> **Status**: Updated post-Phases 2–10 (baseline commit `8ba6c53`). All counts below were verified directly against the repository tree and Python AST parsing.

---

## 1. Summary Counts (Before → After Redesign)

| Surface | Baseline (Phase 1) | Current (Post-Phase 10) | Delta / Notes |
| --- | ---: | ---: | --- |
| Frontend App Router pages (`page.tsx`) | 23 | **35** | +10 public marketing `(marketing)/`, +`/jobs/[id]`, +`/verify-email`; Overview moved `/` → `/dashboard` |
| Frontend Route Handlers (`route.ts`) | 1 | **1** | `/auth/callback` (Supabase PKCE/OTP callback) |
| Frontend Layouts (`layout.tsx`) | 2 | **3** | Added `src/app/(marketing)/layout.tsx` |
| Frontend Permanent Redirects (`308`) | 0 | **3** | `/register`→`/signup`, `/resume-library`→`/resumes`, `/ai-assistant`→`/assistant` (`frontend/next.config.ts`) |
| Backend FastAPI Routers | 17 | **17** | Mounted under `/api/v1` (+ `health.router` dual-mounted at root `/`) |
| Backend Route Handlers (`@router.*`) | 79 | **80** | Added `GET /api/v1/dashboard/counts` (82 reachable paths incl. root `/health`, `/health/db`) |
| Backend Services / Schemas | 20 / 17 | **20 / 17** | Extended `dashboard_service.py` & `schemas/dashboard.py` |
| Supabase Migrations / RLS Tables | 10 / 21 | **10 / 21** | `docs/database-schema.md` now synced through `006`, `009`, `010` |
| Backend Test Files (`pytest`) | 26 | **27** | Added `backend/tests/test_dashboard_counts.py` (**213 passed**) |
| Frontend Test Files (`vitest`) | 16 | **25** | 19 `lib/__tests__` + 6 component RTL suites (**134 passed**) |
| Playwright E2E Spec Files | 0 | **1** | `frontend/e2e/smoke.spec.ts` (**14 passed**) |
| CI/CD Workflows (`.github/`) | 0 | **1** | `.github/workflows/ci.yml` |

---

## 2. Frontend Routes by Category (35 Pages + 1 Handler + 3 Redirects)

### 2.1 Public Marketing (`frontend/src/app/(marketing)/`, 10 Server Component Pages)

Layout: `frontend/src/app/(marketing)/layout.tsx` (`MarketingHeader`, `MarketingFooter`, `robots: { index: true, follow: true }`).

| Route | File Path | Notes |
| --- | --- | --- |
| `/` | `frontend/src/app/(marketing)/page.tsx` | Landing page (`HeroPreview` illustrative, workflow, features, solutions, security, FAQ accordion, CTA, `Organization`+`WebSite`+`SoftwareApplication` JSON-LD) |
| `/features` | `frontend/src/app/(marketing)/features/page.tsx` | Shipped HirePilot AI capabilities grounded in `src/lib/marketing-content.ts` |
| `/solutions` | `frontend/src/app/(marketing)/solutions/page.tsx` | Recruiting teams, hiring managers, platform ops |
| `/pricing` | `frontend/src/app/(marketing)/pricing/page.tsx` | Clearly labelled **illustrative / proposed** tiers (automated billing not active) |
| `/security` | `frontend/src/app/(marketing)/security/page.tsx` | Verified controls (21 RLS tables, JWT/RBAC, signed URLs, prompt sandboxing, encrypted OAuth) |
| `/about` | `frontend/src/app/(marketing)/about/page.tsx` | Product principles & fairness posture |
| `/faq` | `frontend/src/app/(marketing)/faq/page.tsx` | Interactive `Accordion` + `FAQPage` JSON-LD |
| `/privacy` | `frontend/src/app/(marketing)/privacy/page.tsx` | Draft placeholder notice pending legal counsel review |
| `/terms` | `frontend/src/app/(marketing)/terms/page.tsx` | Draft placeholder notice pending legal counsel review |
| `/contact` | `frontend/src/app/(marketing)/contact/page.tsx` | Honest no-backend-endpoint status pointing to demo/signup |

### 2.2 Auth & Onboarding (6 Pages + 1 Route Handler; `X-Robots-Tag: noindex, nofollow`)

| Route | File Path | Protection |
| --- | --- | --- |
| `/login` | `frontend/src/app/login/page.tsx` | Guest-only (authed redirects to `/dashboard`) |
| `/signup` | `frontend/src/app/signup/page.tsx` | Guest-only (`/register` 308-redirects here) |
| `/forgot-password` | `frontend/src/app/forgot-password/page.tsx` | Guest-only |
| `/reset-password` | `frontend/src/app/reset-password/page.tsx` | Recovery session allowed (post-reset → `/dashboard`) |
| `/verify-email` | `frontend/src/app/verify-email/page.tsx` | Public auth Server Component (`noindex, nofollow`) |
| `/onboarding` | `frontend/src/app/onboarding/page.tsx` | Protected (post-onboarding → `/dashboard`) |
| `/auth/callback` | `frontend/src/app/auth/callback/route.ts` | `GET` handler for PKCE/OTP (default next: `/onboarding`) |

### 2.3 Recruiter Workspace (11 Pages; Protected + `noindex, nofollow`)

| Route | File Path | Notable Phase 4–9 Updates |
| --- | --- | --- |
| `/dashboard` | `frontend/src/app/dashboard/page.tsx` | Relocated from `/`; single `<h1>` across empty/unauth/onboarding states |
| `/candidates` | `frontend/src/app/candidates/page.tsx` | `MobileCardList` `<768px` fallback + desktop table |
| `/candidates/[id]` | `frontend/src/app/candidates/[id]/page.tsx` | Split layout moved to `xl:` (`1280px+`); lazy `CandidateEditDrawer` |
| `/resumes` | `frontend/src/app/resumes/page.tsx` | `/resume-library` 308-redirects here; lazy `ResumePreviewDialog` |
| `/jobs` | `frontend/src/app/jobs/page.tsx` | `MobileCardList` `<768px`, direct `/jobs/[id]` links, lazy sheets |
| `/jobs/[id]` | `frontend/src/app/jobs/[id]/page.tsx` | **New** standalone detail page (`PageHeader`, rubric weights, RBAC actions, `/matching?jobId=...`) |
| `/matching` | `frontend/src/app/matching/page.tsx` | Responsive comparison grid (`grid-cols-1 md:grid-cols-2 lg:grid-cols-3`) |
| `/assistant` | `frontend/src/app/assistant/page.tsx` | `/ai-assistant` 308-redirects here; 3-pane inline `2xl:`+, drawers below `2xl:` |
| `/interviews` | `frontend/src/app/interviews/page.tsx` | Mobile agenda list (`md:hidden`) + desktop calendar grid (`hidden md:block`) + `MobileCardList` |
| `/approvals` | `frontend/src/app/approvals/page.tsx` | Tokenized, `>=12px` typography, HITL decision controls preserved |
| `/evaluations` | `frontend/src/app/evaluations/page.tsx` | Lazy `EvalRunDetailSheet`, `DataTableShell` + `MobileCardList` |

### 2.4 Organization Admin & Settings (1 Page; Protected + `noindex, nofollow`)

- `/settings` (`frontend/src/app/settings/page.tsx`) — 6 tabs: `profile`, `organization`, `team`, `integrations` (Google Calendar OAuth), `health`, and **new `audit-logs`** (`src/components/settings/audit-logs-tab.tsx` calling `GET /api/v1/audit-logs` with graceful `403` handling and mobile cards).

### 2.5 Super Admin Console (7 Pages; Protected + `is_super_admin` + `noindex, nofollow`)

- `/admin` (`frontend/src/app/admin/page.tsx`)
- `/admin/users` (`frontend/src/app/admin/users/page.tsx`)
- `/admin/organizations` (`frontend/src/app/admin/organizations/page.tsx`)
- `/admin/ai-monitoring` (`frontend/src/app/admin/ai-monitoring/page.tsx`)
- `/admin/agent-logs` (`frontend/src/app/admin/agent-logs/page.tsx`)
- `/admin/audit-logs` (`frontend/src/app/admin/audit-logs/page.tsx`)
- `/admin/settings` (`frontend/src/app/admin/settings/page.tsx`)

*(All admin tables include `MobileCardList` `<768px` fallbacks, fluid filters, and return links pointing to `/dashboard`.)*

### 2.6 SEO & App Router Metadata Routes

- `frontend/src/app/robots.ts` → `/robots.txt`
- `frontend/src/app/sitemap.ts` → `/sitemap.xml` (10 public URLs only)
- `frontend/src/app/manifest.ts` → `/manifest.webmanifest`
- `frontend/src/app/opengraph-image.tsx` → `/opengraph-image`
- `frontend/public/llms.txt` → `/llms.txt`
- `frontend/src/proxy.ts` + `src/lib/supabase/middleware.ts` (public marketing allowlist; excludes metadata routes)

### 2.7 Intentionally Deferred / Backend-Dependent (Not Built)

- **Candidate Portal & Client Portal**: Require new roles, RLS policies, and backend API endpoints.
- **Automated Billing / Live Pricing**: Deferred; `/pricing` shows illustrative proposed tiers only.
- **Contact Form Submission Backend & `/blog` CMS**: Deferred; `/contact` states no endpoint is configured.

---

## 3. Backend API Contract Summary (80 Handlers)

All existing 79 endpoints documented in Phase 1 are **preserved unchanged**, plus **1 additive endpoint**:

- **`GET /api/v1/dashboard/counts`** (`backend/app/api/v1/routes/dashboard.py`, `DashboardService.get_counts`, `DashboardCountsResponse`)
  - Auth: `Depends(get_current_user)` (caller JWT forwarded to Supabase; strict `organization_id` filter)
  - Queries: 4 parallel `COUNT(*)` calls (`select=id`, `Prefer: count=exact`) — zero full record dumps
  - Returns: `{ organization_id, pending_approvals, upcoming_interviews, active_jobs, candidates }`

*(Router counts: `admin`: 13, `assistant`: 7, `jobs`: 7, `approvals`: 5, `evaluations`: 5, `interviews`: 5, `rag`: 5, `resumes`: 5, `settings`: 5, `candidates`: 4, `integrations`: 4, `matching`: 4, `agent`: 3, `auth`: 3, `dashboard`: 2, `health`: 2 [dual-mounted at `/`], `audit`: 1 = **80** handlers.)*

---

## 4. Auth, RBAC, Schema & CI Summary

- **Auth / Tenant Isolation**: Supabase Bearer JWT (HS256 / JWKS asymmetric) in `backend/app/core/security.py`; active org membership & optional `X-Organization-Id` validation; 5-role canonical RBAC matrix (`owner`, `admin`, `recruiter`, `hiring_manager`, `viewer`) in `permissions.py`; server-side `require_super_admin` on `/api/v1/admin/*`.
- **Database Schema**: 10 migrations (`001`–`010`), 21 public tables with RLS enabled; `docs/database-schema.md` synced to `006`, `009`, and `010`.
- **CI Workflow**: `.github/workflows/ci.yml` covers backend `pytest` and frontend `typecheck`, `lint`, `vitest run`, and `build`.
