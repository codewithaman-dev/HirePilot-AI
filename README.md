# HirePilot AI

Multi-tenant B2B AI Recruitment & Talent Operations workspace built with Next.js 16, FastAPI, LangGraph, Google Gemini, and Supabase (PostgreSQL + pgvector + Auth + Storage).

## Architecture Overview

- **Frontend (`frontend/`)**: Next.js 16 App Router (TypeScript, Tailwind CSS v4, shadcn/ui, Motion, TanStack Query, React Hook Form + Zod, Supabase SSR Auth, standalone build output).
- **Backend (`backend/`)**: Python 3.11+ FastAPI service organized into `api/`, `core/`, `models/`, `schemas/`, `services/`, `agents/`, `tools/`, and `rag/`, with Supabase JWT/JWKS authentication, active organization membership isolation, RBAC, security headers, sliding-window rate limiting, file magic-byte validation, prompt-injection sanitization, optional Sentry error monitoring, structured logging, and audit logging.
- **Agent Orchestration (`backend/app/agents/`, `backend/app/tools/`)**: Real LangGraph `StateGraph` across 7 recruiting workflows (candidate search, job matching, resume Q&A, candidate profile summary, candidate comparison, interview scheduling, recruiter approval request), 8 typed Pydantic-v2 tools (`search_candidates`, `get_candidate_details`, `match_job_description`, `search_resume_knowledge`, `list_jobs`, and approval-gated `check_calendar`, `create_interview`, `send_email`), DB-backed tenant-scoped memory, and honest mock/demo calendar & email adapters when external providers are unconfigured.
- **Database & Auth (`supabase/`)**: Supabase PostgreSQL with `pgcrypto` and `pgvector` (`vector(768)` + HNSW cosine index), 14 core domain tables + `audit_logs` + `assistant_conversations` / `assistant_messages`, role-based RLS (`public.is_org_member(...)`, `public.has_org_role(...)`), vector similarity RPC `public.match_resume_chunks(...)`, and atomic `public.bootstrap_organization_for_user(...)`.
- **Docker (`docker/`)**: Container definitions (`backend.Dockerfile`, `frontend.Dockerfile`, `docker-compose.yml`) mirrored by the root `docker-compose.yml` and `.dockerignore`.
- **Documentation (`docs/`)**: [architecture](docs/architecture.md), [database schema](docs/database-schema.md), [evaluation metrics](docs/evaluation-metrics.md), and [Windows/VS Code setup](docs/setup.md).
- **Evaluations (`evaluation/`)**: 54-case labelled evaluation dataset (`evaluation/phase8_eval_dataset.json`), offline deterministic runner (`evaluation/phase8_eval_runner.py`), and Phase 5 RAG harness (`evaluation/phase5_rag_eval.py`).

## Workspace Routes

| Route | Purpose |
| --- | --- |
| `/` | Overview dashboard (KPIs, pipeline summary, recent activity) |
| `/candidates` | Candidate directory, filtering, and detail pages (`/candidates/[id]`) |
| `/resumes` | Resume upload, magic-byte validation, extraction, and AI parsing |
| `/jobs` | Job requisition CRUD, AI description analysis, and scoring weights |
| `/matching` | Rubric-based candidate–job matching, strengths/gaps, and citations |
| `/assistant` | LangGraph agentic AI assistant with tool timeline, candidate cards, citations, and inline approvals |
| `/interviews` | Interview list + calendar grid, IANA timezone handling, live conflict detection, demo calendar status |
| `/approvals` | Human-in-the-loop approval queue, detail drawer, audit trail, expiry/tamper protection, rejection reason |
| `/evaluations` | Real evaluation runner dashboard, category/latency/cost trends, run detail drawer, agent observability |
| `/settings` | Organization profile, team roles/RBAC, and audit log viewer |

*(Auth routes: `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/onboarding`.)*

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

## Database Migrations (Apply in Order)

1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_phase2_auth_onboarding_roles.sql`
3. `supabase/migrations/003_phase2_rls_hardening.sql`
4. `supabase/migrations/004_phase3_resume_parsing.sql`
5. `supabase/migrations/005_phase4_jobs_matching.sql`
6. `supabase/migrations/006_phase5_rag_assistant.sql`
7. `supabase/migrations/007_phase7_interviews_approvals.sql`
8. `supabase/migrations/008_phase8_eval_monitoring.sql`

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
```

See [docs/setup.md](docs/setup.md) for full Windows PowerShell, VS Code, and Docker Compose instructions.
