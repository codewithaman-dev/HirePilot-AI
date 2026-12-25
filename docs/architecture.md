# HirePilot AI Architecture

HirePilot AI is a multi-tenant B2B AI Recruitment & Talent Operations platform designed around strict organization isolation, explainable rubric-based matching, human-in-the-loop approvals, and auditable AI workflows.

## Monorepo Layout

```text
HirePilot AI/
├── frontend/                   # Next.js 16 App Router (TypeScript, Tailwind v4, shadcn/ui)
├── backend/                    # Python 3.11+ FastAPI API, security, services & AI contracts
│   ├── app/
│   │   ├── api/                # Versioned REST endpoints (/health, /api/v1/*)
│   │   ├── core/               # Settings, JWT/JWKS security, Supabase client, logging, errors
│   │   ├── models/             # Domain entities & table constants
│   │   ├── schemas/            # Pydantic v2 request/response contracts
│   │   ├── services/           # Business logic (health, auth, dashboard, audit)
│   │   ├── agents/             # Base LangGraph/Gemini agent contract & guardrails
│   │   ├── tools/              # Controlled tool registry & approval-gate contract
│   │   └── rag/                # Chunking, embedding, retrieval & resume sandboxing
│   └── tests/                  # Pytest unit & API integration tests
├── supabase/
│   ├── migrations/             # PostgreSQL + pgvector schema, RLS policies & RPCs
│   └── seed_demo.sql           # Optional synthetic demo data (never auto-loaded)
├── docker/                     # Backend & frontend Dockerfiles + compose orchestration
├── docs/                       # Architecture, schema, and setup documentation
└── evaluation/                 # Evaluation suites and safety/fairness fixtures
```

## System Components

### 1. Frontend (`frontend/`)

- **Framework**: Next.js 16 App Router with React 19, TypeScript, and Tailwind CSS v4.
- **UI & Motion**: `shadcn/ui` primitives, `lucide-react` icons, and `motion` (`motion/react`) honoring `MotionConfig reducedMotion="user"`.
- **State & Forms**: TanStack Query for server state, React Hook Form + Zod for client-side validation, and `@supabase/ssr` for session management.
- **Health & Connectivity Transparency**: Calls both `GET /api/v1/health` and `GET /api/v1/health/db` to surface real backend and Supabase database status (`connected`, `not_configured`, or `unreachable`).

### 2. Backend (`backend/`)

- **API Layer**: FastAPI with request-ID propagation, structured logging, CORS configuration, and centralized exception handlers.
- **Authentication & Multi-Tenancy**:
  - Verifies Supabase JWTs (HS256 via `SUPABASE_JWT_SECRET`, with JWKS fallback).
  - Resolves active organization membership from `public.organization_members` (`status = 'active'`), validating any optional `X-Organization-Id` header against active memberships.
- **Security & AI Guardrails**:
  - File upload validation checks extension, MIME type, magic bytes (PDF/DOCX/TXT), file size (`MAX_UPLOAD_MB`), and filename sanitization.
  - Untrusted resume text is sanitized and wrapped in `<untrusted_resume_content>` boundaries to mitigate prompt injection.
  - Consequential actions (such as scheduling interviews) require human approval records in `public.approval_requests`.
  - Every security-relevant or workflow action is recorded in `public.audit_logs`.

### 3. Data & Vector Layer (`supabase/`)

- **PostgreSQL + pgvector**: Stores organization, membership, candidate, resume, job, match, interview, approval, agent execution, evaluation, and audit records.
- **Vector Search**: `public.resume_chunks` stores `vector(768)` embeddings indexed with an HNSW cosine index (`vector_cosine_ops`) and queried through `public.match_resume_chunks(...)`.
- **Row Level Security (RLS)**: Enabled on all 15 tables, anchored to `public.is_org_member(organization_id)` and `public.user_organization_ids()`.

## Key Request Flows

1. **Onboarding (`POST /api/v1/auth/bootstrap-organization`)**:
   - Authenticated user submits organization name.
   - Backend idempotently creates the `organizations` row, upserts `profiles`, inserts an active `admin` row in `organization_members`, and writes an `audit_logs` entry.
2. **Real Database Readiness (`GET /api/v1/health/db`)**:
   - Backend verifies Supabase URL/keys are configured, executes a lightweight PostgREST query against `organizations`, and returns `connected`, `not_configured`, or `unreachable` with latency and sanitized detail.
3. **Organization Overview (`GET /api/v1/dashboard/overview`)**:
   - Aggregates organization-scoped counts (`candidates`, `resumes`, `jobs`, `approval_requests`, `interview_events`) alongside recent `agent_runs` and `audit_logs`.
