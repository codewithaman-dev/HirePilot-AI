# HirePilot AI — Route, Backend, Auth & Test Inventory

> **Scope & Method**: Static read-only audit of `frontend/src/`, `backend/app/`, `supabase/`, `evaluation/`, `docker/`, and `docs/`. No application code, configs, migrations, or `.env*` files were modified, and no secret values were read or printed.

---

## 1. Executive Summary & Exact Counts

| Surface | Count | Key Finding |
| --- | ---: | --- |
| Frontend App Router pages (`page.tsx`) | **23** | All authenticated/app-oriented; **0 public marketing pages** exist (`/` is the protected Recruiter Overview dashboard) |
| Frontend Route Handlers (`route.ts`) | **1** | `/auth/callback` (Supabase PKCE/OTP callback). **0** Next.js `/api/*` proxy routes |
| Frontend Layouts (`layout.tsx`) | **2** | Root (`src/app/layout.tsx`), Super Admin (`src/app/admin/layout.tsx`) |
| Backend FastAPI Routers | **17** | Mounted under `/api/v1` (plus `health.router` also mounted at root `/`) |
| Backend Route Handlers (`@router.*`) | **79** | Exact AST count across `backend/app/api/v1/routes/*.py` (79 decorators; `health.router` is dual-mounted = **81** reachable paths incl. root `/health`, `/health/db`, plus `/docs`, `/redoc`, `/openapi.json`) |
| Backend Services (`app/services/*.py`) | **20** | Modular service layer wrapping Supabase, Gemini, LangGraph, RAG, OAuth |
| Backend Pydantic Schemas (`app/schemas/*.py`) | **17** | 1:1 domain schema modules matching routers |
| Supabase Migrations | **10** | `001`–`010`; **21 public tables**, all with RLS enabled (`docs/database-schema.md` only documents through `008` / 17 tables) |
| Backend Test Files (`backend/tests/test_*.py`) | **26** | Pytest + pytest-asyncio (`conftest.py` present) |
| Frontend Test Files (`frontend/src/lib/__tests__/*.test.ts*`) | **16** | Vitest unit/schema/API-wrapper tests |
| Evaluation Scripts & Datasets (`evaluation/`) | **4** | 2 Python runners + 2 JSON datasets (+ `README.md`) |
| CI/CD Workflows (`.github/`) | **0** | `.github/` directory is **missing** |

---

## 2. Frontend Route Classification (`frontend/src/`)

### 2.1 App Router Pages & Handlers by Category

| Category | Route | File Path | Auth / Protection | Notes |
| --- | --- | --- | --- | --- |
| **Public Marketing** | *(none)* | — | — | **No public marketing pages exist.** `/` renders the recruiter Overview dashboard and redirects unauthenticated users to `/login?next=/` when Supabase is configured (`src/lib/auth-redirect.ts`). |
| **Auth / Onboarding** | `/login` | `frontend/src/app/login/page.tsx` | Guest-only (redirects authed users to `/`) | Supabase email/password sign-in; handles `?error=auth_callback_failed` |
| **Auth / Onboarding** | `/signup` | `frontend/src/app/signup/page.tsx` | Guest-only (redirects authed users to `/`) | Existing signup route (master prompt asks for `/register`) |
| **Auth / Onboarding** | `/forgot-password` | `frontend/src/app/forgot-password/page.tsx` | Guest-only (redirects authed users to `/`) | Password reset request |
| **Auth / Onboarding** | `/reset-password` | `frontend/src/app/reset-password/page.tsx` | Public auth (allows recovery session) | Password reset completion |
| **Auth / Onboarding** | `/auth/callback` | `frontend/src/app/auth/callback/route.ts` | Public auth (`GET` Route Handler) | Exchanges PKCE `code` or verifies `token_hash` OTP (`recovery`, `signup`, `email`, `magiclink`, `invite`) with safe redirect |
| **Auth / Onboarding** | `/onboarding` | `frontend/src/app/onboarding/page.tsx` | Protected | Creates org workspace via `POST /api/v1/auth/bootstrap-organization` |
| **Recruiter Workspace** | `/` | `frontend/src/app/page.tsx` | Protected | **Overview / Dashboard** (`AppShell`, KPI grid, pipeline chart, approvals, interviews, AI activity) |
| **Recruiter Workspace** | `/candidates` | `frontend/src/app/candidates/page.tsx` | Protected | Tenant-isolated candidate directory with filters & edit drawer |
| **Recruiter Workspace** | `/candidates/[id]` | `frontend/src/app/candidates/[id]/page.tsx` | Protected | Dynamic candidate profile, structured extraction, resume preview |
| **Recruiter Workspace** | `/resumes` | `frontend/src/app/resumes/page.tsx` | Protected | Resume Library & uploader (master prompt asks for `/resume-library`) |
| **Recruiter Workspace** | `/jobs` | `frontend/src/app/jobs/page.tsx` | Protected | Job descriptions table, filters, AI analyzer; **detail uses a sheet** (no `/jobs/[id]`) |
| **Recruiter Workspace** | `/matching` | `frontend/src/app/matching/page.tsx` | Protected | Evidence-cited rubric matching, weights editor, comparison dialog, CSV/JSON export |
| **Recruiter Workspace** | `/assistant` | `frontend/src/app/assistant/page.tsx` | Protected | RAG + LangGraph AI assistant & SSE stream (master prompt asks for `/ai-assistant`) |
| **Recruiter Workspace** | `/interviews` | `frontend/src/app/interviews/page.tsx` | Protected | Interview calendar grid, scheduling dialog, conflict detection |
| **Recruiter Workspace** | `/approvals` | `frontend/src/app/approvals/page.tsx` | Protected | Human-in-the-loop approval queue, detail sheet, decision dialog |
| **Recruiter Workspace** | `/evaluations` | `frontend/src/app/evaluations/page.tsx` | Protected | Evaluation suites, run history, charts, redacted agent observability |
| **Organization Admin** | `/settings` | `frontend/src/app/settings/page.tsx` | Protected (tab-level RBAC via API) | Single tabbed route combining `profile`, `organization`, `team`, `integrations` (Google Calendar OAuth), and `health` (no separate `/org-admin` route) |
| **Super Admin** | `/admin` | `frontend/src/app/admin/page.tsx` | Protected + `is_super_admin` gate | Platform overview KPIs (`admin/layout.tsx` sets `robots: noindex, nofollow`) |
| **Super Admin** | `/admin/users` | `frontend/src/app/admin/users/page.tsx` | Protected + `is_super_admin` gate | Platform user list, detail, status & org role mutations |
| **Super Admin** | `/admin/organizations` | `frontend/src/app/admin/organizations/page.tsx` | Protected + `is_super_admin` gate | Platform org list, privacy-safe detail, suspend/activate |
| **Super Admin** | `/admin/ai-monitoring` | `frontend/src/app/admin/ai-monitoring/page.tsx` | Protected + `is_super_admin` gate | Cross-tenant AI telemetry & monitoring |
| **Super Admin** | `/admin/agent-logs` | `frontend/src/app/admin/agent-logs/page.tsx` | Protected + `is_super_admin` gate | Redacted platform agent & tool execution logs |
| **Super Admin** | `/admin/audit-logs` | `frontend/src/app/admin/audit-logs/page.tsx` | Protected + `is_super_admin` gate | Merged platform & org audit log viewer |
| **Super Admin** | `/admin/settings` | `frontend/src/app/admin/settings/page.tsx` | Protected + `is_super_admin` gate | Non-secret platform settings & feature flags |
| **Candidate Portal** | *(none)* | — | — | **Missing** (no routes, roles, or backend endpoints) |
| **Client Portal** | *(none)* | — | — | **Missing** (no routes, roles, or backend endpoints) |
| **API / Health / Internal** | *(none in Next.js)* | — | — | Browser calls FastAPI directly via `NEXT_PUBLIC_API_URL` (`src/lib/env.ts`, `src/lib/api.ts`) |

### 2.2 App Router Special Files & Middleware

| File | Purpose |
| --- | --- |
| `frontend/src/proxy.ts` | Next.js 16 proxy middleware entrypoint delegating to `updateSession()` (`matcher` excludes `_next/static`, `_next/image`, `favicon.ico`, and static image extensions) |
| `frontend/src/lib/supabase/middleware.ts` | Refreshes Supabase SSR session cookies and enforces `evaluateRouteAccess()` redirects |
| `frontend/src/app/layout.tsx` | Root HTML layout (`Inter`, `JetBrains_Mono`, global `metadata` with `robots: { index: true, follow: false }`, wraps `<Providers>`) |
| `frontend/src/app/admin/layout.tsx` | Nested metadata override (`robots: { index: false, follow: false }`) |
| `frontend/src/app/providers.tsx` | Client providers: `QueryClientProvider`, `WorkspaceProvider`, `MotionConfig (reducedMotion="user")`, `TooltipProvider`, `Toaster` (`sonner`) |
| `frontend/src/app/loading.tsx` | Root loading UI (no nested route-level `loading.tsx` files) |
| `frontend/src/app/error.tsx` | Root error boundary (no nested route-level `error.tsx` files) |
| `frontend/src/app/global-error.tsx` | Global error boundary |
| `frontend/src/app/not-found.tsx` | 404 fallback |
| `frontend/src/app/robots.ts` | Allows `/login`, `/signup`, `/forgot-password`; disallows private app/auth/admin paths (does **not** disallow `/`, and no `sitemap.ts` exists) |
| `frontend/src/app/icon.svg` | App icon |

### 2.3 Frontend Auth Context, Guards & API Wrappers

- **Context / Hooks**: `frontend/src/hooks/use-workspace.ts` exports `WorkspaceProvider`, `useWorkspace`, `hasWorkspacePermission`, `useDashboardOverview`, `useTeamMembers`, `useBackendHealth`, `useDatabaseHealth`.
- **Route Access Guard**: `frontend/src/lib/auth-redirect.ts` defines `PROTECTED_APP_ROUTES`, `PUBLIC_AUTH_ROUTES`, `GUEST_ONLY_AUTH_ROUTES`, `resolveSafeRedirectPath()` (blocks control chars, `//`, `/\`, cross-origin, `/auth/callback` loops), and `evaluateRouteAccess()`.
- **Supabase Clients**: `frontend/src/lib/supabase/client.ts`, `frontend/src/lib/supabase/server.ts`, `frontend/src/lib/supabase/middleware.ts`.
- **Navigation Config**: `frontend/src/lib/navigation.ts` (`APP_NAV_ITEMS` — 10 recruiter items); `frontend/src/components/admin/admin-shell.tsx` (`ADMIN_NAV_ITEMS` — 7 admin items; client-side `is_super_admin` UI gate).
- **API Client Wrappers** (`frontend/src/lib/`): `api.ts` (core `apiRequest` + `ApiError` + Zod envelope validation + health/auth/dashboard/audit/settings), `admin-api.ts`, `agent-api.ts` (incl. SSE), `approvals-api.ts`, `assistant-api.ts` (incl. RAG + SSE), `candidates-api.ts`, `evaluations-api.ts`, `integrations-api.ts`, `interviews-api.ts`, `jobs-api.ts`, `matching-api.ts`, `resumes-api.ts` (incl. multipart upload).
- **Shared Schemas / Types**: `schemas.ts`, `admin-types.ts`, `agent-types.ts`, `phase3-types.ts`, `phase4-types.ts`, `phase5-types.ts`, `phase6-types.ts`.

---

## 3. Master Prompt Route Gap Analysis

| Requested Route | Status | Current Implementation / Gap |
| --- | --- | --- |
| **Public Marketing** | | |
| `/` | **PARTIAL / MISALIGNED** | Exists at `frontend/src/app/page.tsx`, but renders the **protected Recruiter Overview**, not a public marketing landing page. |
| `/features` | **MISSING** | No route or content |
| `/solutions` | **MISSING** | No route or content |
| `/pricing` | **MISSING** | No route or content (no billing/tier backend schema) |
| `/about` | **MISSING** | No route or content |
| `/contact` | **MISSING** | No route, form, or backend contact endpoint |
| `/security` | **MISSING** | No route or content |
| `/privacy` | **MISSING** | No route or legal copy |
| `/terms` | **MISSING** | No route or legal copy |
| `/faq` | **MISSING** | No route or content |
| `/blog` | **MISSING** | No route, CMS, or posts |
| **Auth / Onboarding** | | |
| `/login` | **EXISTING** | `frontend/src/app/login/page.tsx` |
| `/register` | **MISSING** (alias: `/signup`) | Implemented at `frontend/src/app/signup/page.tsx`; no `/register` route or redirect |
| `/forgot-password` | **EXISTING** | `frontend/src/app/forgot-password/page.tsx` |
| `/reset-password` | **EXISTING** | `frontend/src/app/reset-password/page.tsx` |
| `/verify-email` | **MISSING** | No dedicated page; email confirmation relies on Supabase `/auth/callback` (`frontend/src/app/auth/callback/route.ts`) |
| *(bonus)* `/onboarding` | **EXISTING** | `frontend/src/app/onboarding/page.tsx` |
| **Recruiter Workspace** | | |
| `/dashboard` | **MISSING** (currently at `/`) | Overview lives at `frontend/src/app/page.tsx`; moving marketing to `/` will require relocating Overview to `/dashboard` (and updating `auth-redirect.ts`, `navigation.ts`, `login/page.tsx`, `robots.ts`, `admin-shell.tsx`) |
| `/candidates` | **EXISTING** | `frontend/src/app/candidates/page.tsx` |
| `/candidates/[id]` | **EXISTING** | `frontend/src/app/candidates/[id]/page.tsx` |
| `/resume-library` | **MISSING** (alias: `/resumes`) | Implemented at `frontend/src/app/resumes/page.tsx`; no `/resume-library` route or redirect |
| `/jobs` | **EXISTING** | `frontend/src/app/jobs/page.tsx` |
| `/jobs/[id]` | **MISSING** (sheet-only) | Backend `GET /api/v1/jobs/{job_id}` exists; frontend uses `job-detail-sheet.tsx` inside `/jobs` |
| `/matching` | **EXISTING** | `frontend/src/app/matching/page.tsx` |
| `/ai-assistant` | **MISSING** (alias: `/assistant`) | Implemented at `frontend/src/app/assistant/page.tsx`; no `/ai-assistant` route or redirect |
| `/interviews` | **EXISTING** | `frontend/src/app/interviews/page.tsx` |
| `/approvals` | **EXISTING** | `frontend/src/app/approvals/page.tsx` |
| `/evaluations` | **EXISTING** | `frontend/src/app/evaluations/page.tsx` |
| `/settings` | **EXISTING** | `frontend/src/app/settings/page.tsx` (5 tabs: `profile`, `organization`, `team`, `integrations`, `health`) |
| **Org Admin & Super Admin** | | |
| Org Admin console | **PARTIAL** | Handled inside `/settings` tabs (`organization`, `team`, `integrations`) + `/evaluations` + backend `audit-logs` API (`GET /api/v1/audit-logs`, currently has no dedicated org-level audit-log page) |
| `/admin` | **EXISTING** | `frontend/src/app/admin/page.tsx` + 6 subroutes: `/admin/users`, `/admin/organizations`, `/admin/ai-monitoring`, `/admin/agent-logs`, `/admin/audit-logs`, `/admin/settings` |
| **Portals** | | |
| Candidate Portal | **MISSING** | No frontend routes, no `candidate` role in `ALLOWED_ROLES`, no backend endpoints or RLS policies |
| Client Portal | **MISSING** | No frontend routes, no `client` role in `ALLOWED_ROLES`, no backend endpoints or RLS policies |

> **Route Slug Warning**: Moving `/` → `/dashboard` and deciding whether to keep `/signup`, `/resumes`, `/assistant` as canonical URLs (with redirects from `/register`, `/resume-library`, `/ai-assistant`) or rename them affects `navigation.ts`, `auth-redirect.ts`, `robots.ts`, `login/page.tsx`, `admin-shell.tsx`, and frontend/E2E links.

---

## 4. Backend Framework, Versions & Architecture

Source: `backend/requirements.txt` & `backend/pyproject.toml` (`requires-python = ">=3.11"`).

| Package | Version Constraint | Purpose |
| --- | --- | --- |
| `fastapi` | `>=0.115.0,<1.0.0` | API framework |
| `uvicorn[standard]` | `>=0.32.0,<1.0.0` | ASGI server |
| `pydantic` | `>=2.9.0,<3.0.0` | Request/response schemas |
| `pydantic-settings` | `>=2.6.0,<3.0.0` | Typed env config (`app/core/config.py`) |
| `PyJWT[cryptography]` | `>=2.9.0,<3.0.0` | Supabase JWT verification (HS256 + JWKS RS/ES/EdDSA) |
| `httpx` | `>=0.27.0,<1.0.0` | Shared async HTTP client (Supabase REST/Storage, external APIs) |
| `supabase` | `>=2.10.0,<3.0.0` | Supabase Python SDK |
| `google-genai` | `>=1.0.0,<2.0.0` | Gemini LLM & embeddings (`gemini-3.5-flash-lite`, `gemini-embedding-001`, 768-dim default) |
| `langgraph` | `>=0.2.0,<1.0.0` | Recruitment agent graph orchestration |
| `python-multipart` | `>=0.0.12,<1.0.0` | Resume multipart file uploads |
| `pypdf` | `>=5.0.0,<6.0.0` | PDF text extraction |
| `python-docx` | `>=1.1.0,<2.0.0` | DOCX text extraction |
| `tzdata` | `>=2024.1` | IANA timezone DB for interview scheduling |
| `pytest` (dev) | `>=8.3.0,<9.0.0` | Test runner |
| `pytest-asyncio` (dev) | `>=0.24.0,<1.0.0` | Async test support (`asyncio_mode = "auto"`) |

### 4.1 Middleware & Core Infrastructure (`backend/app/main.py`, `backend/app/core/`)

- **Middleware**: `RateLimitMiddleware` (in-memory sliding window: `120/min` general, `30/min` expensive prefixes `/api/v1/agent/`, `/api/v1/assistant/`, `/api/v1/rag/`, `/api/v1/resumes/upload`, `/api/v1/evaluations/runs`; skips `/health` and `/api/v1/health/db`; disabled when `ENVIRONMENT=test`), `CORSMiddleware` (rejects `*` with credentials), request-ID + security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, HSTS in `production`, `Cache-Control: no-store` on `/api/*`).
- **Core Modules** (`backend/app/core/`): `audit.py`, `config.py`, `crypto.py`, `errors.py`, `logging.py`, `monitoring.py` (Sentry), `permissions.py`, `rate_limit.py`, `security.py`, `supabase.py`.
- **Agents / RAG / Tools**:
  - `backend/app/agents/`: `base.py`, `memory.py`, `recruitment_graph.py`
  - `backend/app/rag/`: `base.py`, `chunker.py`, `embeddings.py`, `grounded_qa.py`, `ingestion.py`, `retriever.py`
  - `backend/app/tools/`: `adapters.py`, `base.py`, `recruitment_tools.py`, `registry.py`
- **Services** (`backend/app/services/`, 20 files): `admin_service.py`, `agent_service.py`, `approval_service.py`, `assistant_service.py`, `audit_service.py`, `auth_service.py`, `candidate_matching_engine.py`, `candidate_service.py`, `dashboard_service.py`, `evaluation_service.py`, `gemini_resume_parser.py`, `google_calendar_oauth.py`, `health_service.py`, `interview_service.py`, `job_analyzer_service.py`, `job_service.py`, `matching_service.py`, `resume_extraction_service.py`, `resume_service.py`, `settings_service.py`.

---

## 5. Auth, Authorization & Tenant Isolation

1. **JWT Verification** (`backend/app/core/security.py`): `get_authenticated_user` validates Bearer tokens via `verify_supabase_jwt_async` (HS256 secret or Supabase JWKS asymmetric keys with pinned algorithm list, audience check, and UUID `sub` validation).
2. **Active Tenant Resolution** (`get_current_user`): Queries `organization_members` (`status = 'active'`) and `profiles` via `service_role`. Optional `X-Organization-Id` header is validated as a UUID and strictly matched against the user's active memberships (returns `403` on cross-org access or suspended membership/account). Falls back to `profiles.default_organization_id` or earliest active membership.
3. **RBAC Permission Matrix** (`backend/app/core/permissions.py`):
   - **Roles**: `owner`, `admin`, `recruiter`, `hiring_manager`, `viewer`.
   - **Resources**: `candidates`, `jobs`, `settings`, `approvals`, `evaluations`, `team`.
   - **Actions**: `read`, `write`, `delete`, `review`, `billing`, `transfer_ownership`, `manage_owners`.
   - `ensure_organization_access()` / `ensure_tenant_access()` guard resource-level org matching in services.
4. **Super Admin Authorization** (`require_super_admin`): Router-level dependency on `/api/v1/admin/*`; requires active `account_status` and either `profiles.is_super_admin = true` or email in `SUPER_ADMIN_EMAILS`. Org membership is optional for super admins.
5. **Upload & Prompt-Injection Defenses** (`backend/app/core/security.py`): `sanitize_filename`, `validate_resume_upload` (extension + MIME + PDF/DOCX magic bytes + UTF-8 check + `MAX_UPLOAD_MB` cap, default 10 MB), `strip_prompt_delimiters`, `sanitize_untrusted_resume_text` (flags 6 injection classes and wraps in `<untrusted_resume_content>`).

> **Note on Dual-Layer Isolation**: Backend routes query Supabase with `service_role` and enforce org/RBAC in FastAPI dependencies + service guards; direct client Supabase access is locked down by PostgreSQL RLS policies (`001`–`010`) and private Storage bucket policies (`resumes`).

---

## 6. Complete Backend API Contract (Preserve During Redesign)

All routers below are mounted under `/api/v1` (`backend/app/api/v1/router.py`). `health.router` is also mounted at root `/` (`backend/app/main.py`).

### Health (`health.py` — 2 endpoints; dual-mounted)
- `GET /health` & `GET /api/v1/health` — Public (service health)
- `GET /health/db` & `GET /api/v1/health/db` — Public (Supabase connectivity)

### Auth & Onboarding (`auth.py` — 3 endpoints)
- `GET /api/v1/auth/me` — `get_current_user`
- `POST /api/v1/auth/bootstrap-organization` — `get_authenticated_user`
- `POST /api/v1/auth/bootstrap-tenant` — `get_authenticated_user` (alias)

### Dashboard & Audit (`dashboard.py` — 1, `audit.py` — 1)
- `GET /api/v1/dashboard/overview` — `get_current_user`
- `GET /api/v1/audit-logs` — `get_current_user`

### Settings & Integrations (`settings.py` — 5, `integrations.py` — 4)
- `PATCH /api/v1/settings/profile` — `get_current_user`
- `PATCH /api/v1/settings/organization` — `settings:write`
- `GET /api/v1/settings/team` — `team:read`
- `PATCH /api/v1/settings/team/{member_id}` — `team:write`
- `DELETE /api/v1/settings/team/{member_id}` — `team:delete`
- `GET /api/v1/integrations/google-calendar/status` — `get_current_user`
- `POST /api/v1/integrations/google-calendar/connect` — `settings:write`
- `GET /api/v1/integrations/google-calendar/callback` — Public CSRF-safe single-use `state_hash` callback (`302` redirect)
- `DELETE /api/v1/integrations/google-calendar` — `settings:write`

### Candidates & Resumes (`candidates.py` — 4, `resumes.py` — 5)
- `GET /api/v1/candidates` — `candidates:read`
- `GET /api/v1/candidates/{candidate_id}` — `candidates:read`
- `PATCH /api/v1/candidates/{candidate_id}` — `candidates:write`
- `DELETE /api/v1/candidates/{candidate_id}` — `candidates:delete`
- `GET /api/v1/resumes` — `candidates:read`
- `POST /api/v1/resumes/upload` — `candidates:write`
- `POST /api/v1/resumes/{resume_id}/retry` — `candidates:write`
- `GET /api/v1/resumes/{resume_id}/signed-url` — `candidates:read`
- `DELETE /api/v1/resumes/{resume_id}` — `candidates:delete`

### Jobs & Matching (`jobs.py` — 7, `matching.py` — 4)
- `GET /api/v1/jobs` — `jobs:read`
- `POST /api/v1/jobs` — `jobs:write`
- `POST /api/v1/jobs/analyze` — `jobs:write`
- `GET /api/v1/jobs/{job_id}` — `jobs:read`
- `PATCH /api/v1/jobs/{job_id}` — `jobs:write`
- `POST /api/v1/jobs/{job_id}/archive` — `jobs:write`
- `DELETE /api/v1/jobs/{job_id}` — `jobs:delete`
- `POST /api/v1/matching/jobs/{job_id}/run` — `candidates:write`
- `GET /api/v1/matching/jobs/{job_id}` — `candidates:read`
- `GET /api/v1/matching/jobs/{job_id}/export` — `candidates:read` (CSV/JSON attachment)
- `GET /api/v1/matching/{match_id}` — `candidates:read`

### RAG, Assistant & Agent (`rag.py` — 5, `assistant.py` — 7, `agent.py` — 3)
- `GET /api/v1/rag/status` — `candidates:read`
- `POST /api/v1/rag/resumes/{resume_id}/index` — `candidates:write`
- `POST /api/v1/rag/index-all` — `candidates:write`
- `DELETE /api/v1/rag/resumes/{resume_id}/chunks` — `candidates:delete`
- `POST /api/v1/rag/search` — `candidates:read`
- `GET /api/v1/assistant/conversations` — `candidates:read`
- `POST /api/v1/assistant/conversations` — `candidates:read`
- `GET /api/v1/assistant/conversations/{conversation_id}` — `candidates:read`
- `PATCH /api/v1/assistant/conversations/{conversation_id}` — `candidates:read`
- `DELETE /api/v1/assistant/conversations/{conversation_id}` — `candidates:read`
- `POST /api/v1/assistant/conversations/{conversation_id}/messages` — `candidates:read`
- `POST /api/v1/assistant/conversations/{conversation_id}/stream` — `candidates:read` (SSE)
- `GET /api/v1/agent/tools` — `candidates:read`
- `POST /api/v1/agent/conversations/{conversation_id}/run` — `candidates:read`
- `POST /api/v1/agent/conversations/{conversation_id}/stream` — `candidates:read` (SSE)

### Approvals, Interviews & Evaluations (`approvals.py` — 5, `interviews.py` — 5, `evaluations.py` — 5)
- `GET /api/v1/approvals` — `approvals:read`
- `GET /api/v1/approvals/{approval_id}` — `approvals:read`
- `POST /api/v1/approvals` — `approvals:write`
- `POST /api/v1/approvals/{approval_id}/decision` — `approvals:review`
- `POST /api/v1/approvals/{approval_id}/cancel` — `approvals:write`
- `GET /api/v1/interviews` — `candidates:read`
- `POST /api/v1/interviews/conflicts` — `candidates:read`
- `POST /api/v1/interviews` — `candidates:write`
- `PATCH /api/v1/interviews/{interview_id}` — `candidates:write`
- `DELETE /api/v1/interviews/{interview_id}` — `candidates:delete`
- `GET /api/v1/evaluations/summary` — `evaluations:read`
- `GET /api/v1/evaluations/observability` — `evaluations:read`
- `GET /api/v1/evaluations/runs` — `evaluations:read`
- `GET /api/v1/evaluations/runs/{run_id}` — `evaluations:read`
- `POST /api/v1/evaluations/runs` — `evaluations:write`

### Super Admin (`admin.py` — 13 endpoints; router-level `require_super_admin`)
- `GET /api/v1/admin/overview`
- `GET /api/v1/admin/users`
- `GET /api/v1/admin/users/{user_id}`
- `PATCH /api/v1/admin/users/{user_id}/status`
- `PATCH /api/v1/admin/users/{user_id}/role`
- `GET /api/v1/admin/organizations`
- `GET /api/v1/admin/organizations/{org_id}`
- `PATCH /api/v1/admin/organizations/{org_id}/status`
- `GET /api/v1/admin/ai-monitoring`
- `GET /api/v1/admin/agent-logs`
- `GET /api/v1/admin/audit-logs`
- `GET /api/v1/admin/settings`
- `PATCH /api/v1/admin/settings`

---

## 7. Supabase Schema & Migrations (`supabase/`)

### 7.1 Migration History (10 SQL files, 21 tables, RLS enabled on all)

| Migration | Tables Created / Notable Changes |
| --- | --- |
| `001_initial_schema.sql` | 15 tables: `organizations`, `profiles`, `organization_members`, `candidates`, `resumes`, `jobs`, `candidate_job_matches`, `resume_chunks` (pgvector `vector(768)` HNSW), `approval_requests`, `interview_events`, `agent_runs`, `agent_tool_logs`, `evaluation_runs`, `evaluation_cases`, `audit_logs`. RLS enabled on all + helper functions (`user_organization_ids`, `is_org_member`, `has_org_role`, `is_org_admin`) + `match_resume_chunks` & `bootstrap_organization_for_user` RPCs. |
| `002_phase2_auth_onboarding_roles.sql` | Role-based RLS hardening across domain tables + `is_org_owner()` + updated `bootstrap_organization_for_user`. |
| `003_phase2_rls_hardening.sql` | `profiles_select_shared_org`, `protect_profile_sensitive_columns()`, `protect_last_active_owner()` (advisory lock), stricter `jobs` / `approval_requests` / `candidate_job_matches` policies. |
| `004_phase3_resume_parsing.sql` | `can_write_org_data()`, `is_org_admin_or_recruiter()`, `storage_object_org_id()`, private Storage bucket `'resumes'` RLS policies (`select`/`insert`/`update`/`delete`). |
| `005_phase4_jobs_matching.sql` | Columns/indexes supporting Phase 4 job analysis and matching (no new tables). |
| `006_phase5_rag_assistant.sql` | 2 tables: `assistant_conversations`, `assistant_messages` (owner-scoped RLS) + updated `match_resume_chunks`. |
| `007_phase7_interviews_approvals.sql` | Schema updates for Phase 7 interviews/approvals (no new tables). |
| `008_phase8_eval_monitoring.sql` | Schema updates for Phase 8 eval monitoring (no new tables). |
| `009_phase11_super_admin.sql` | 2 tables: `platform_audit_logs` (super-admin SELECT RLS), `platform_settings` (authenticated SELECT RLS); adds `profiles.is_super_admin`, `account_status`, `last_active_at`, `organizations.status`, `protect_organization_status()`, `is_super_admin()`, updated `protect_profile_sensitive_columns()`. |
| `010_phase12_google_calendar_oauth.sql` | 2 tables: `calendar_connections`, `calendar_oauth_states`. RLS enabled with **zero authenticated policies** and `REVOKE ALL FROM anon, authenticated` (`service_role` only). |

- **Documentation drift**: `docs/database-schema.md` documents migrations `001`–`008` ("14 Domain Tables + `audit_logs`") and omits `009_phase11_super_admin.sql`, `010_phase12_google_calendar_oauth.sql`, and the `006` assistant tables from its headline count.
- **Seed Data** (`supabase/seed_demo.sql`): Inserts demo rows into `organizations`, `jobs`, `candidates`, `candidate_job_matches`, `approval_requests`, and `audit_logs` (profile & membership inserts are commented out for manual UUID binding).

---

## 8. Tests, Evaluation & CI/CD Inventory

- **Backend tests (`backend/tests/`, 26 files + `conftest.py`)**:
  `test_auth_and_overview.py`, `test_gemini_resume_parser.py`, `test_health.py`, `test_job_analyzer_and_matching_engine.py`, `test_phase11_super_admin.py`, `test_phase12_google_oauth.py`, `test_phase2_auth_settings_dashboard.py`, `test_phase2_tdd_fixes.py`, `test_phase3_resumes_candidates_api.py`, `test_phase3_tdd_fixes.py`, `test_phase4_jobs_matching_api.py`, `test_phase4_tdd_fixes.py`, `test_phase5_rag_assistant_api.py`, `test_phase5_rag_audit_fixes.py`, `test_phase5_rag_engine.py`, `test_phase6_approvals_interviews_evals.py`, `test_phase6_langgraph_agent.py`, `test_phase6_recruitment_tools.py`, `test_phase6_tool_audit.py`, `test_phase7_adapters_and_conflicts.py`, `test_phase7_interviews_approvals.py`, `test_phase7_security_review.py`, `test_phase8_evaluations_monitoring.py`, `test_phase9_e2e_workflows.py`, `test_resume_extraction.py`, `test_security.py`.
- **Frontend tests (`frontend/src/lib/__tests__/`, 16 files)**:
  `phase1.test.ts`, `phase2.test.ts`, `phase2_tdd.test.ts`, `phase3_candidates.test.ts`, `phase3_resumes.test.ts`, `phase3_tdd.test.ts`, `phase4_jobs.test.ts`, `phase4_matching.test.ts`, `phase4_tdd.test.ts`, `phase5_assistant.test.ts`, `phase6_agent.test.ts`, `phase7_interviews_approvals.test.ts`, `phase8_evaluations.test.ts`, `phase9_consistency.test.ts`, `phase11_admin.test.ts`, `phase12_integrations.test.ts`.
  - **Missing test layers**: No Playwright E2E tests, no React Testing Library component tests, no `axe-core` accessibility tests.
- **Evaluation (`evaluation/`)**: `phase5_rag_eval.py` + `rag_eval_dataset.json`, `phase8_eval_runner.py` + `phase8_eval_dataset.json`, `README.md`.
- **Docker**: Root `docker-compose.yml` + `docker/docker-compose.yml`, `docker/backend.Dockerfile`, `docker/frontend.Dockerfile`, `backend/Dockerfile`.
- **CI/CD**: **No `.github/` workflows** exist in the repository.

---

## 9. Key Blockers & Notes for Redesign Planning

1. **No public marketing site / `/` collision**: `/` is currently the protected Recruiter Overview dashboard. Launching a public marketing site at `/` requires relocating Overview to `/dashboard` and updating redirects, navigation, and `robots.ts` (plus adding `sitemap.ts`).
2. **Backend-less requested features**: Candidate Portal, Client Portal, `/pricing` billing/plans, `/contact` submission persistence, and `/blog` CMS have **zero** backend endpoints, roles, or database tables today.
3. **Route naming mismatches**: `/signup` vs `/register`, `/resumes` vs `/resume-library`, `/assistant` vs `/ai-assistant`, missing `/jobs/[id]` (sheet-only), missing `/verify-email`, and no standalone org-level audit-log page (API `GET /api/v1/audit-logs` exists).
4. **No CI/CD or browser E2E suite**: `.github/`, Playwright, and `axe-core` are not yet set up.
5. **Schema doc drift**: `docs/database-schema.md` lags migrations `006` (headline count), `009`, and `010`.
