# HirePilot AI Setup Guide (Windows PowerShell & VS Code)

## Prerequisites

- **Python 3.11+** (verified with Python 3.13)
- **Node.js 20+ / 22+** and `npm`
- **Supabase Project** (or local Supabase CLI) with PostgreSQL + `pgvector`
- **Google Gemini API Key** (optional for Phase 1 health checks; required for AI workflows)
- **VS Code** (recommended extensions: *Python*, *Pylance*, *ESLint*, *Tailwind CSS IntelliSense*)

---

## 1. Clone & Configure Environment

Open the repository in VS Code (`File -> Open Folder... -> HirePilot AI`) and open the integrated **PowerShell** terminal (`Ctrl + \``):

1. Create the root `.env` file for the backend:

   ```powershell
   Copy-Item .env.example .env
   ```

   Edit `.env` with your Supabase and Gemini credentials.

2. Create `frontend\.env.local` with **ONLY** the three public `NEXT_PUBLIC_*` variables (never copy `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, or `GEMINI_API_KEY` into `frontend\.env.local`):

   ```powershell
   @"
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
   NEXT_PUBLIC_API_URL=http://localhost:8000
   "@ | Set-Content -Path frontend\.env.local -Encoding UTF8
   ```

Never commit `.env` or `frontend\.env.local`.

---

## 2. Provision the Supabase Database

1. Open your Supabase project -> **SQL Editor**.
2. Execute the migrations in order:
   1. [../supabase/migrations/001_initial_schema.sql](../supabase/migrations/001_initial_schema.sql)
   2. [../supabase/migrations/002_phase2_auth_onboarding_roles.sql](../supabase/migrations/002_phase2_auth_onboarding_roles.sql) (idempotent Phase 2 migration: `owner` role, onboarding metadata, `candidates.pipeline_stage`, updated RLS policies, and `bootstrap_organization_for_user` RPC)
   3. [../supabase/migrations/003_phase2_rls_hardening.sql](../supabase/migrations/003_phase2_rls_hardening.sql) (idempotent Phase 2 RLS hardening, profile protection trigger, atomic last-active-owner trigger)
   4. [../supabase/migrations/004_phase3_resume_parsing.sql](../supabase/migrations/004_phase3_resume_parsing.sql) (Phase 3 resume extraction & parsing metadata + indexes)
   5. [../supabase/migrations/005_phase4_jobs_matching.sql](../supabase/migrations/005_phase4_jobs_matching.sql) (Phase 4 jobs & rubric matching columns/indexes)
   6. [../supabase/migrations/006_phase5_rag_assistant.sql](../supabase/migrations/006_phase5_rag_assistant.sql) (Phase 5 pgvector chunk columns, `assistant_conversations`, `assistant_messages`, `match_resume_chunks` RPC)
   7. [../supabase/migrations/007_phase7_interviews_approvals.sql](../supabase/migrations/007_phase7_interviews_approvals.sql) (Phase 7 `expired`/`failed` approval statuses, expiry/hash/execution metadata, interview timezones/provider/demo fields)
   8. [../supabase/migrations/008_phase8_eval_monitoring.sql](../supabase/migrations/008_phase8_eval_monitoring.sql) (Phase 8 evaluation run/case telemetry columns & `agent_runs` cost/error columns)
3. *(Optional, local/dev only)* Execute [../supabase/seed_demo.sql](../supabase/seed_demo.sql) if you want synthetic demo data. Never load demo data in production.

---

## 3. Backend Setup & Verification (PowerShell)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pytest -v
```

Start the FastAPI development server:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Verify endpoints in another PowerShell terminal:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
Invoke-RestMethod http://127.0.0.1:8000/api/v1/health
Invoke-RestMethod http://127.0.0.1:8000/api/v1/health/db
```

---

## 4. Frontend Setup & Verification (PowerShell)

```powershell
cd frontend
npm install
npm run typecheck
npm run lint
npm test
npm run build
```

Start the Next.js development server:

```powershell
npm run dev
```

Open `http://localhost:3000` in your browser.

---

## 5. Docker Compose (Optional)

Run both backend (`:8000`) and frontend (`:3000`) containers from the repository root:

```powershell
docker compose up --build
```

Or using the compose file in `docker/`:

```powershell
docker compose -f docker/docker-compose.yml up --build
```

---

## 6. VS Code Multi-Service Tips

- Open two split PowerShell terminals in VS Code:
  - **Terminal 1 (`backend`)**: `cd backend; .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000`
  - **Terminal 2 (`frontend`)**: `cd frontend; npm run dev`
- Use **Python: Select Interpreter** (`Ctrl+Shift+P`) and choose `backend\.venv\Scripts\python.exe` so Pylance resolves FastAPI, Pydantic, and pytest imports cleanly.
