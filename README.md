# HirePilot AI

Multi-tenant B2B AI Recruitment & Talent Operations workspace built with Next.js 16, FastAPI, LangGraph, Google Gemini, and Supabase (PostgreSQL + pgvector + Auth + Storage).

## Architecture Overview

- **Frontend (`frontend/`)**: Next.js 16 App Router (TypeScript, Tailwind CSS v4, shadcn/ui, Motion, TanStack Query, React Hook Form + Zod, Supabase SSR Auth, standalone build output). Public marketing pages are Server Components under `src/app/(marketing)/`; protected workspace and admin routes default to `noindex, nofollow` with `X-Robots-Tag` headers.
- **Backend (`backend/`)**: Python 3.11+ FastAPI service organized into `api/`, `core/`, `models/`, `schemas/`, `services/`, `agents/`, `tools/`, and `rag/`, with Supabase JWT/JWKS authentication, active organization membership isolation, RBAC, security headers, sliding-window rate limiting, file magic-byte validation, prompt-injection sanitization, optional Sentry error monitoring, structured logging, and audit logging.
- **Agent Orchestration (`backend/app/agents/`, `backend/app/tools/`)**: Real LangGraph `StateGraph` across 7 recruiting workflows (candidate search, job matching, resume Q&A, candidate profile summary, candidate comparison, interview scheduling, recruiter approval request), 8 typed Pydantic-v2 tools (`search_candidates`, `get_candidate_details`, `match_job_description`, `search_resume_knowledge`, `list_jobs`, and approval-gated `check_calendar`, `create_interview`, `send_email`), DB-backed tenant-scoped memory, and honest mock/demo calendar & email adapters when external providers are unconfigured.
- **Database & Auth (`supabase/`)**: Supabase PostgreSQL with `pgcrypto` and `pgvector` (`vector(768)` + HNSW cosine index), 10 sequential migrations, **21 RLS-enabled public tables**, role-based RLS (`public.is_org_member(...)`, `public.has_org_role(...)`), vector similarity RPC `public.match_resume_chunks(...)`, and atomic `public.bootstrap_organization_for_user(...)`.
- **Docker (`docker/`)**: Container definitions (`backend.Dockerfile`, `frontend.Dockerfile`, `docker-compose.yml`) mirrored by the root `docker-compose.yml` and `.dockerignore`.
- **CI/CD (`.github/workflows/ci.yml`)**: Automated backend `pytest` and frontend `typecheck`, `lint`, `vitest run`, and `build` pipeline.
- **Documentation (`docs/`)**:
  - Core: [architecture](docs/architecture.md), [database schema](docs/database-schema.md), [evaluation metrics](docs/evaluation-metrics.md), [Windows/VS Code setup](docs/setup.md)
  - Redesign & Audit Reports: [design system](docs/design-system.md), [route inventory](docs/route-inventory.md), [performance report](docs/performance-report.md), [SEO report](docs/seo-report.md), [accessibility report](docs/accessibility-report.md), [security review](docs/security-review.md), [testing report](docs/testing-report.md), [tooling guide](docs/tooling-guide.md), [redesign roadmap](docs/redesign-roadmap.md)
- **Evaluations (`evaluation/`)**: 54-case labelled evaluation dataset (`evaluation/phase8_eval_dataset.json`), offline deterministic runner (`evaluation/phase8_eval_runner.py`), and Phase 5 RAG harness (`evaluation/phase5_rag_eval.py`).

## Routes

### Public Marketing Routes (`index, follow`)
`/`, `/features`, `/solutions`, `/security`, `/pricing` *(illustrative tiers)*, `/about`, `/faq`, `/contact` *(no live form endpoint yet)*, `/privacy` *(draft)*, `/terms` *(draft)*

SEO assets: `/robots.txt`, `/sitemap.xml`, `/manifest.webmanifest`, `/opengraph-image`, `/llms.txt`.

### Protected Workspace & Admin Routes (`noindex, nofollow`)

| Route | Purpose |
| --- | --- |
| `/dashboard` | Overview dashboard (KPIs, pipeline summary, recent activity) |
| `/candidates` | Candidate directory, filtering, and detail pages (`/candidates/[id]`) |
| `/resumes` | Resume upload, magic-byte validation, extraction, and AI parsing |
| `/jobs` | Job requisition CRUD, AI description analysis, scoring weights, and standalone detail view (`/jobs/[id]`) |
| `/matching` | Rubric-based candidate–job matching, strengths/gaps, comparison dialog, and citations |
| `/assistant` | LangGraph agentic AI assistant with tool timeline, candidate cards, citations, and inline approvals |
| `/interviews` | Interview list + calendar grid (mobile agenda fallback), IANA timezone handling, conflict detection |
| `/approvals` | Human-in-the-loop approval queue, detail drawer, audit trail, expiry/tamper protection |
| `/evaluations` | Real evaluation runner dashboard, category/latency/cost trends, run detail drawer, agent observability |
| `/settings` | Profile, organization, team roles/RBAC, integrations, org audit logs (`?tab=audit-logs`), and health status |
| `/admin/*` | Separate Super Admin console (overview, users, organizations, AI monitoring, agent logs, audit logs, settings) |

*(Auth routes: `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email`, `/onboarding`. Permanent 308 redirects: `/register` → `/signup`, `/resume-library` → `/resumes`, `/ai-assistant` → `/assistant`.)*

## Environment Variables

### Backend (`.env`)

Required for full functionality:
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`
- `GEMINI_API_KEY` (optional for offline deterministic checks/tests; enables live Gemini parsing, embeddings, RAG QA, and LangGraph intent/synthesis)

Key defaults & optional integrations:
- `RAG_MIN_SIMILARITY=0.66`
- `GOOGLE_CALENDAR_ACCESS_TOKEN` / `GOOGLE_CALENDAR_ID` *(optional — defaults to honest `demo_calendar` mode with `is_demo_event=true`)*
- `RESEND_API_KEY` / `EMAIL_FROM` *(optional — defaults to honest `mock_email` mode with `delivered=false`)*
- `SENTRY_DSN` / `SENTRY_ENVIRONMENT` *(optional — no-op when unconfigured; PII scrubbed via `before_send`)*

### Frontend (`frontend/.env.local`)

Only public variables belong in `frontend/.env.local`:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_API_URL`
- `NEXT_PUBLIC_SITE_URL` *(optional — defaults to `https://hirepilot.ai` for canonicals, sitemap, and `metadataBase`)*

## Database Migrations (Apply in Order)

1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_phase2_auth_onboarding_roles.sql`
3. `supabase/migrations/003_phase2_rls_hardening.sql`
4. `supabase/migrations/004_phase3_resume_parsing.sql`
5. `supabase/migrations/005_phase4_jobs_matching.sql`
6. `supabase/migrations/006_phase5_rag_assistant.sql`
7. `supabase/migrations/007_phase7_interviews_approvals.sql`
8. `supabase/migrations/008_phase8_eval_monitoring.sql`
9. `supabase/migrations/009_phase11_super_admin.sql`
10. `supabase/migrations/010_phase12_google_calendar_oauth.sql`

*(Optional synthetic demo data: `supabase/seed_demo.sql` — never auto-loaded.)*

## Quick Start & Verification (Windows PowerShell)

```powershell
# Backend
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pytest -q tests
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000

# Offline Phase 8 Evaluation Suite (54 cases across 9 categories)
cd ..
backend\.venv\Scripts\python.exe evaluation\phase8_eval_runner.py

# Frontend
cd frontend
npm install
npm run typecheck
npm test
npm run lint
npm run build
npm run dev

# Frontend Playwright E2E / Responsive / axe-core Smoke (requires running app)
npx playwright test

# Bundle Analyzer (optional)
$env:ANALYZE = "true"; npm run build
```

See [docs/setup.md](docs/setup.md) for full Windows PowerShell, VS Code, and Docker Compose instructions.
