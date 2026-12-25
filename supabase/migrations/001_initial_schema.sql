-- ==============================================================================
-- HirePilot AI - Initial Multi-Tenant Schema & RLS Policies
-- Migration: 001_initial_schema.sql
-- Target: Supabase PostgreSQL 15+ with pgcrypto and pgvector
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Extensions
-- ------------------------------------------------------------------------------
create extension if not exists pgcrypto;
create extension if not exists vector;

-- ------------------------------------------------------------------------------
-- 2. Trigger Helpers
-- ------------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ------------------------------------------------------------------------------
-- 3. Core Tables (14 Domain Tables + audit_logs)
-- ------------------------------------------------------------------------------

-- 3.1 Organizations (Tenant Root)
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_organizations_updated_at on public.organizations;
create trigger trg_organizations_updated_at
  before update on public.organizations
  for each row execute function public.set_updated_at();

-- 3.2 Profiles (1:1 with Supabase auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  avatar_url text,
  default_organization_id uuid references public.organizations(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_default_org on public.profiles (default_organization_id);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- 3.3 Organization Members (RBAC & Multi-Org Membership)
create table if not exists public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'viewer'
    check (role in ('admin', 'recruiter', 'hiring_manager', 'viewer')),
  status text not null default 'active'
    check (status in ('active', 'invited', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_organization_members_org_user unique (organization_id, user_id)
);

create index if not exists idx_org_members_org_id on public.organization_members (organization_id);
create index if not exists idx_org_members_user_id on public.organization_members (user_id);
create index if not exists idx_org_members_user_status on public.organization_members (user_id, status);

drop trigger if exists trg_organization_members_updated_at on public.organization_members;
create trigger trg_organization_members_updated_at
  before update on public.organization_members
  for each row execute function public.set_updated_at();

-- 3.4 Candidates
-- Note: Intentionally excludes protected/sensitive personal attributes
-- (e.g., age, gender, race, religion, nationality, marital status, disability)
-- to enforce fair, job-relevant evaluation and scoring.
create table if not exists public.candidates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  full_name text not null,
  email text,
  phone text,
  location text,
  current_title text,
  years_experience numeric(4, 1),
  skills jsonb not null default '[]'::jsonb,
  education jsonb not null default '[]'::jsonb,
  work_history jsonb not null default '[]'::jsonb,
  summary text,
  source text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.candidates is
  'Organization-scoped candidate records. Excludes protected/sensitive personal attributes from storage and scoring.';

create index if not exists idx_candidates_org_id on public.candidates (organization_id);
create index if not exists idx_candidates_org_email on public.candidates (organization_id, email);
create index if not exists idx_candidates_org_created on public.candidates (organization_id, created_at desc);

drop trigger if exists trg_candidates_updated_at on public.candidates;
create trigger trg_candidates_updated_at
  before update on public.candidates
  for each row execute function public.set_updated_at();

-- 3.5 Resumes
create table if not exists public.resumes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  candidate_id uuid references public.candidates(id) on delete set null,
  storage_bucket text not null default 'resumes',
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  file_size_bytes bigint not null check (file_size_bytes >= 0),
  sha256_hash text,
  parse_status text not null default 'pending'
    check (parse_status in ('pending', 'processing', 'parsed', 'failed')),
  raw_text text,
  extracted_json jsonb not null default '{}'::jsonb,
  prompt_injection_flags jsonb not null default '[]'::jsonb,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_resumes_org_id on public.resumes (organization_id);
create index if not exists idx_resumes_org_candidate on public.resumes (organization_id, candidate_id);
create index if not exists idx_resumes_org_hash on public.resumes (organization_id, sha256_hash);

drop trigger if exists trg_resumes_updated_at on public.resumes;
create trigger trg_resumes_updated_at
  before update on public.resumes
  for each row execute function public.set_updated_at();

-- 3.6 Jobs
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null,
  department text,
  location text,
  employment_type text,
  description_text text not null,
  requirements_json jsonb not null default '{}'::jsonb,
  rubric_json jsonb not null default '{}'::jsonb,
  status text not null default 'draft'
    check (status in ('draft', 'open', 'paused', 'closed', 'archived')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_jobs_org_id on public.jobs (organization_id);
create index if not exists idx_jobs_org_status on public.jobs (organization_id, status);

drop trigger if exists trg_jobs_updated_at on public.jobs;
create trigger trg_jobs_updated_at
  before update on public.jobs
  for each row execute function public.set_updated_at();

-- 3.7 Candidate Job Matches
create table if not exists public.candidate_job_matches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  candidate_id uuid not null references public.candidates(id) on delete cascade,
  overall_score numeric(5, 2) not null check (overall_score >= 0 and overall_score <= 100),
  rubric_breakdown jsonb not null default '{}'::jsonb,
  evidence_citations jsonb not null default '[]'::jsonb,
  limitations text,
  model_version text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_candidate_job_matches_org_id on public.candidate_job_matches (organization_id);
create index if not exists idx_candidate_job_matches_org_job_score
  on public.candidate_job_matches (organization_id, job_id, overall_score desc);
create index if not exists idx_candidate_job_matches_org_candidate
  on public.candidate_job_matches (organization_id, candidate_id);

drop trigger if exists trg_candidate_job_matches_updated_at on public.candidate_job_matches;
create trigger trg_candidate_job_matches_updated_at
  before update on public.candidate_job_matches
  for each row execute function public.set_updated_at();

-- 3.8 Resume Chunks + 768-dim pgvector HNSW Cosine Index
create table if not exists public.resume_chunks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  resume_id uuid not null references public.resumes(id) on delete cascade,
  candidate_id uuid references public.candidates(id) on delete set null,
  chunk_index integer not null check (chunk_index >= 0),
  content text not null,
  embedding vector(768),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint uq_resume_chunks_resume_index unique (resume_id, chunk_index)
);

create index if not exists idx_resume_chunks_org_id on public.resume_chunks (organization_id);
create index if not exists idx_resume_chunks_org_candidate on public.resume_chunks (organization_id, candidate_id);
create index if not exists idx_resume_chunks_resume_id on public.resume_chunks (resume_id);
create index if not exists idx_resume_chunks_embedding_hnsw
  on public.resume_chunks using hnsw (embedding vector_cosine_ops);

-- 3.9 Human-in-the-Loop Approval Requests
create table if not exists public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  action_type text not null,
  target_entity_type text not null,
  target_entity_id uuid,
  payload jsonb not null default '{}'::jsonb,
  rationale text,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'executed', 'cancelled')),
  requested_by uuid references auth.users(id) on delete set null,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_approval_requests_org_status
  on public.approval_requests (organization_id, status);
create index if not exists idx_approval_requests_org_created
  on public.approval_requests (organization_id, created_at desc);

drop trigger if exists trg_approval_requests_updated_at on public.approval_requests;
create trigger trg_approval_requests_updated_at
  before update on public.approval_requests
  for each row execute function public.set_updated_at();

-- 3.10 Interview Events
create table if not exists public.interview_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  candidate_id uuid not null references public.candidates(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete set null,
  approval_request_id uuid references public.approval_requests(id) on delete set null,
  scheduled_start timestamptz not null,
  scheduled_end timestamptz not null,
  interview_type text not null default 'video',
  meeting_link text,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'completed', 'cancelled', 'rescheduled', 'no_show')),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_interview_events_time_range check (scheduled_end > scheduled_start)
);

create index if not exists idx_interview_events_org_start
  on public.interview_events (organization_id, scheduled_start);
create index if not exists idx_interview_events_org_candidate
  on public.interview_events (organization_id, candidate_id);

drop trigger if exists trg_interview_events_updated_at on public.interview_events;
create trigger trg_interview_events_updated_at
  before update on public.interview_events
  for each row execute function public.set_updated_at();

-- 3.11 Agent Runs
create table if not exists public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  workflow_name text not null,
  input_summary text,
  output_summary text,
  status text not null default 'completed'
    check (status in ('running', 'completed', 'failed', 'awaiting_approval', 'cancelled')),
  latency_ms integer check (latency_ms is null or latency_ms >= 0),
  token_usage jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_agent_runs_org_created
  on public.agent_runs (organization_id, created_at desc);
create index if not exists idx_agent_runs_org_workflow
  on public.agent_runs (organization_id, workflow_name);

drop trigger if exists trg_agent_runs_updated_at on public.agent_runs;
create trigger trg_agent_runs_updated_at
  before update on public.agent_runs
  for each row execute function public.set_updated_at();

-- 3.12 Agent Tool Logs
create table if not exists public.agent_tool_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  agent_run_id uuid not null references public.agent_runs(id) on delete cascade,
  tool_name text not null,
  tool_input jsonb not null default '{}'::jsonb,
  tool_output jsonb not null default '{}'::jsonb,
  status text not null default 'completed'
    check (status in ('running', 'completed', 'failed', 'blocked', 'awaiting_approval')),
  requires_approval boolean not null default false,
  approval_request_id uuid references public.approval_requests(id) on delete set null,
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_agent_tool_logs_org_run
  on public.agent_tool_logs (organization_id, agent_run_id, created_at asc);

-- 3.13 Evaluation Runs
create table if not exists public.evaluation_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  suite_name text not null,
  model_name text not null,
  metrics jsonb not null default '{}'::jsonb,
  pass_rate numeric(5, 2) check (pass_rate is null or (pass_rate >= 0 and pass_rate <= 100)),
  total_cases integer not null default 0 check (total_cases >= 0),
  passed_cases integer not null default 0 check (passed_cases >= 0 and passed_cases <= total_cases),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_evaluation_runs_org_created
  on public.evaluation_runs (organization_id, created_at desc);

-- 3.14 Evaluation Cases
create table if not exists public.evaluation_cases (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  evaluation_run_id uuid not null references public.evaluation_runs(id) on delete cascade,
  case_name text not null,
  input_payload jsonb not null default '{}'::jsonb,
  expected_output jsonb not null default '{}'::jsonb,
  actual_output jsonb not null default '{}'::jsonb,
  score numeric(5, 2) check (score is null or (score >= 0 and score <= 100)),
  passed boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_evaluation_cases_org_run
  on public.evaluation_cases (organization_id, evaluation_run_id);

-- 3.15 Audit Logs (Append-only; written by backend service_role or SECURITY DEFINER RPCs)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid,
  actor_type text not null default 'user'
    check (actor_type in ('user', 'agent', 'system')),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_org_created
  on public.audit_logs (organization_id, created_at desc);
create index if not exists idx_audit_logs_org_entity
  on public.audit_logs (organization_id, entity_type, entity_id);

-- ------------------------------------------------------------------------------
-- 4. Organization Membership & RBAC Helper Functions
-- ------------------------------------------------------------------------------
-- SECURITY DEFINER avoids RLS recursion when policies on organization_members
-- and operational tables inspect active memberships for auth.uid().

create or replace function public.user_organization_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select om.organization_id
  from public.organization_members om
  where om.user_id = auth.uid()
    and om.status = 'active';
$$;

create or replace function public.is_org_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = auth.uid()
      and om.status = 'active'
  );
$$;

create or replace function public.has_org_role(
  p_organization_id uuid,
  p_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = auth.uid()
      and om.status = 'active'
      and om.role = any(p_roles)
  );
$$;

create or replace function public.is_org_admin(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_org_role(p_organization_id, array['admin']);
$$;

revoke all on function public.user_organization_ids() from public, anon;
grant execute on function public.user_organization_ids() to authenticated, service_role;

revoke all on function public.is_org_member(uuid) from public, anon;
grant execute on function public.is_org_member(uuid) to authenticated, service_role;

revoke all on function public.has_org_role(uuid, text[]) from public, anon;
grant execute on function public.has_org_role(uuid, text[]) to authenticated, service_role;

revoke all on function public.is_org_admin(uuid) from public, anon;
grant execute on function public.is_org_admin(uuid) to authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Row Level Security (RLS) Enablement & Role-Based Policies
-- ------------------------------------------------------------------------------
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.organization_members enable row level security;
alter table public.candidates enable row level security;
alter table public.resumes enable row level security;
alter table public.jobs enable row level security;
alter table public.candidate_job_matches enable row level security;
alter table public.resume_chunks enable row level security;
alter table public.approval_requests enable row level security;
alter table public.interview_events enable row level security;
alter table public.agent_runs enable row level security;
alter table public.agent_tool_logs enable row level security;
alter table public.evaluation_runs enable row level security;
alter table public.evaluation_cases enable row level security;
alter table public.audit_logs enable row level security;

-- Organizations: active members can read; org admins can update.
-- Organization creation is performed via bootstrap_organization_for_user (service_role).
drop policy if exists "organizations_select_member" on public.organizations;
create policy "organizations_select_member"
  on public.organizations for select
  to authenticated
  using (public.is_org_member(id));

drop policy if exists "organizations_update_admin" on public.organizations;
create policy "organizations_update_admin"
  on public.organizations for update
  to authenticated
  using (public.is_org_admin(id))
  with check (public.is_org_admin(id));

-- Profiles: users can view their own profile or co-members in shared organizations,
-- and insert/update their own profile.
drop policy if exists "profiles_select_shared_org" on public.profiles;
create policy "profiles_select_shared_org"
  on public.profiles for select
  to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1
      from public.organization_members om
      where om.user_id = profiles.id
        and om.status = 'active'
        and om.organization_id in (select public.user_organization_ids())
    )
  );

drop policy if exists "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self"
  on public.profiles for insert
  to authenticated
  with check (id = auth.uid());

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- Organization Members: members can view their org roster; org admins manage members.
drop policy if exists "organization_members_select_member" on public.organization_members;
create policy "organization_members_select_member"
  on public.organization_members for select
  to authenticated
  using (user_id = auth.uid() or public.is_org_member(organization_id));

drop policy if exists "organization_members_insert_admin" on public.organization_members;
create policy "organization_members_insert_admin"
  on public.organization_members for insert
  to authenticated
  with check (public.is_org_admin(organization_id));

drop policy if exists "organization_members_update_admin" on public.organization_members;
create policy "organization_members_update_admin"
  on public.organization_members for update
  to authenticated
  using (public.is_org_admin(organization_id))
  with check (public.is_org_admin(organization_id));

drop policy if exists "organization_members_delete_admin" on public.organization_members;
create policy "organization_members_delete_admin"
  on public.organization_members for delete
  to authenticated
  using (public.is_org_admin(organization_id));

-- Candidates (read: all active org members; write: admin/recruiter/hiring_manager; delete: admin/recruiter)
drop policy if exists "candidates_org_select" on public.candidates;
create policy "candidates_org_select"
  on public.candidates for select
  to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists "candidates_org_insert" on public.candidates;
create policy "candidates_org_insert"
  on public.candidates for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']));

drop policy if exists "candidates_org_update" on public.candidates;
create policy "candidates_org_update"
  on public.candidates for update
  to authenticated
  using (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']))
  with check (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']));

drop policy if exists "candidates_org_delete" on public.candidates;
create policy "candidates_org_delete"
  on public.candidates for delete
  to authenticated
  using (public.has_org_role(organization_id, array['admin', 'recruiter']));

-- Resumes (read: all active org members; write: admin/recruiter/hiring_manager; delete: admin/recruiter)
drop policy if exists "resumes_org_select" on public.resumes;
create policy "resumes_org_select"
  on public.resumes for select
  to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists "resumes_org_insert" on public.resumes;
create policy "resumes_org_insert"
  on public.resumes for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']));

drop policy if exists "resumes_org_update" on public.resumes;
create policy "resumes_org_update"
  on public.resumes for update
  to authenticated
  using (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']))
  with check (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']));

drop policy if exists "resumes_org_delete" on public.resumes;
create policy "resumes_org_delete"
  on public.resumes for delete
  to authenticated
  using (public.has_org_role(organization_id, array['admin', 'recruiter']));

-- Jobs (read: all active org members; write: admin/recruiter/hiring_manager; delete: admin/recruiter)
drop policy if exists "jobs_org_select" on public.jobs;
create policy "jobs_org_select"
  on public.jobs for select
  to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists "jobs_org_insert" on public.jobs;
create policy "jobs_org_insert"
  on public.jobs for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']));

drop policy if exists "jobs_org_update" on public.jobs;
create policy "jobs_org_update"
  on public.jobs for update
  to authenticated
  using (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']))
  with check (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']));

drop policy if exists "jobs_org_delete" on public.jobs;
create policy "jobs_org_delete"
  on public.jobs for delete
  to authenticated
  using (public.has_org_role(organization_id, array['admin', 'recruiter']));

-- Candidate Job Matches (read: all active org members; write: admin/recruiter/hiring_manager; delete: admin/recruiter)
drop policy if exists "candidate_job_matches_org_select" on public.candidate_job_matches;
create policy "candidate_job_matches_org_select"
  on public.candidate_job_matches for select
  to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists "candidate_job_matches_org_insert" on public.candidate_job_matches;
create policy "candidate_job_matches_org_insert"
  on public.candidate_job_matches for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']));

drop policy if exists "candidate_job_matches_org_update" on public.candidate_job_matches;
create policy "candidate_job_matches_org_update"
  on public.candidate_job_matches for update
  to authenticated
  using (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']))
  with check (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']));

drop policy if exists "candidate_job_matches_org_delete" on public.candidate_job_matches;
create policy "candidate_job_matches_org_delete"
  on public.candidate_job_matches for delete
  to authenticated
  using (public.has_org_role(organization_id, array['admin', 'recruiter']));

-- Resume Chunks (read: all active org members; write: admin/recruiter/hiring_manager; delete: admin/recruiter)
drop policy if exists "resume_chunks_org_select" on public.resume_chunks;
create policy "resume_chunks_org_select"
  on public.resume_chunks for select
  to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists "resume_chunks_org_insert" on public.resume_chunks;
create policy "resume_chunks_org_insert"
  on public.resume_chunks for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']));

drop policy if exists "resume_chunks_org_update" on public.resume_chunks;
create policy "resume_chunks_org_update"
  on public.resume_chunks for update
  to authenticated
  using (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']))
  with check (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']));

drop policy if exists "resume_chunks_org_delete" on public.resume_chunks;
create policy "resume_chunks_org_delete"
  on public.resume_chunks for delete
  to authenticated
  using (public.has_org_role(organization_id, array['admin', 'recruiter']));

-- Approval Requests (read: all active org members; write: admin/recruiter/hiring_manager; delete: admin)
drop policy if exists "approval_requests_org_select" on public.approval_requests;
create policy "approval_requests_org_select"
  on public.approval_requests for select
  to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists "approval_requests_org_insert" on public.approval_requests;
create policy "approval_requests_org_insert"
  on public.approval_requests for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']));

drop policy if exists "approval_requests_org_update" on public.approval_requests;
create policy "approval_requests_org_update"
  on public.approval_requests for update
  to authenticated
  using (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']))
  with check (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']));

drop policy if exists "approval_requests_org_delete" on public.approval_requests;
create policy "approval_requests_org_delete"
  on public.approval_requests for delete
  to authenticated
  using (public.has_org_role(organization_id, array['admin']));

-- Interview Events (read: all active org members; write: admin/recruiter/hiring_manager; delete: admin/recruiter)
drop policy if exists "interview_events_org_select" on public.interview_events;
create policy "interview_events_org_select"
  on public.interview_events for select
  to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists "interview_events_org_insert" on public.interview_events;
create policy "interview_events_org_insert"
  on public.interview_events for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']));

drop policy if exists "interview_events_org_update" on public.interview_events;
create policy "interview_events_org_update"
  on public.interview_events for update
  to authenticated
  using (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']))
  with check (public.has_org_role(organization_id, array['admin', 'recruiter', 'hiring_manager']));

drop policy if exists "interview_events_org_delete" on public.interview_events;
create policy "interview_events_org_delete"
  on public.interview_events for delete
  to authenticated
  using (public.has_org_role(organization_id, array['admin', 'recruiter']));

-- Agent Runs (read: all active org members; write: admin or backend service_role)
drop policy if exists "agent_runs_org_select" on public.agent_runs;
create policy "agent_runs_org_select"
  on public.agent_runs for select
  to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists "agent_runs_org_insert" on public.agent_runs;
create policy "agent_runs_org_insert"
  on public.agent_runs for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['admin']));

drop policy if exists "agent_runs_org_update" on public.agent_runs;
create policy "agent_runs_org_update"
  on public.agent_runs for update
  to authenticated
  using (public.has_org_role(organization_id, array['admin']))
  with check (public.has_org_role(organization_id, array['admin']));

drop policy if exists "agent_runs_org_delete" on public.agent_runs;
create policy "agent_runs_org_delete"
  on public.agent_runs for delete
  to authenticated
  using (public.has_org_role(organization_id, array['admin']));

-- Agent Tool Logs (read: all active org members; write: admin or backend service_role)
drop policy if exists "agent_tool_logs_org_select" on public.agent_tool_logs;
create policy "agent_tool_logs_org_select"
  on public.agent_tool_logs for select
  to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists "agent_tool_logs_org_insert" on public.agent_tool_logs;
create policy "agent_tool_logs_org_insert"
  on public.agent_tool_logs for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['admin']));

drop policy if exists "agent_tool_logs_org_update" on public.agent_tool_logs;
create policy "agent_tool_logs_org_update"
  on public.agent_tool_logs for update
  to authenticated
  using (public.has_org_role(organization_id, array['admin']))
  with check (public.has_org_role(organization_id, array['admin']));

drop policy if exists "agent_tool_logs_org_delete" on public.agent_tool_logs;
create policy "agent_tool_logs_org_delete"
  on public.agent_tool_logs for delete
  to authenticated
  using (public.has_org_role(organization_id, array['admin']));

-- Evaluation Runs (read: all active org members; write: admin or backend service_role)
drop policy if exists "evaluation_runs_org_select" on public.evaluation_runs;
create policy "evaluation_runs_org_select"
  on public.evaluation_runs for select
  to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists "evaluation_runs_org_insert" on public.evaluation_runs;
create policy "evaluation_runs_org_insert"
  on public.evaluation_runs for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['admin']));

drop policy if exists "evaluation_runs_org_update" on public.evaluation_runs;
create policy "evaluation_runs_org_update"
  on public.evaluation_runs for update
  to authenticated
  using (public.has_org_role(organization_id, array['admin']))
  with check (public.has_org_role(organization_id, array['admin']));

drop policy if exists "evaluation_runs_org_delete" on public.evaluation_runs;
create policy "evaluation_runs_org_delete"
  on public.evaluation_runs for delete
  to authenticated
  using (public.has_org_role(organization_id, array['admin']));

-- Evaluation Cases (read: all active org members; write: admin or backend service_role)
drop policy if exists "evaluation_cases_org_select" on public.evaluation_cases;
create policy "evaluation_cases_org_select"
  on public.evaluation_cases for select
  to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists "evaluation_cases_org_insert" on public.evaluation_cases;
create policy "evaluation_cases_org_insert"
  on public.evaluation_cases for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['admin']));

drop policy if exists "evaluation_cases_org_update" on public.evaluation_cases;
create policy "evaluation_cases_org_update"
  on public.evaluation_cases for update
  to authenticated
  using (public.has_org_role(organization_id, array['admin']))
  with check (public.has_org_role(organization_id, array['admin']));

drop policy if exists "evaluation_cases_org_delete" on public.evaluation_cases;
create policy "evaluation_cases_org_delete"
  on public.evaluation_cases for delete
  to authenticated
  using (public.has_org_role(organization_id, array['admin']));

-- Audit Logs (SELECT only for authenticated org members; writes only via service_role / SECURITY DEFINER RPCs)
drop policy if exists "audit_logs_org_select" on public.audit_logs;
create policy "audit_logs_org_select"
  on public.audit_logs for select
  to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists "audit_logs_org_insert" on public.audit_logs;

-- ------------------------------------------------------------------------------
-- 6. RPC Functions
-- ------------------------------------------------------------------------------

-- 6.1 Vector Similarity Search RPC
create or replace function public.match_resume_chunks(
  p_organization_id uuid,
  p_query_embedding vector(768),
  p_match_count int default 10,
  p_candidate_id uuid default null
)
returns table (
  id uuid,
  organization_id uuid,
  resume_id uuid,
  candidate_id uuid,
  chunk_index integer,
  content text,
  metadata jsonb,
  similarity double precision
)
language sql
stable
set search_path = public, extensions
as $$
  select
    rc.id,
    rc.organization_id,
    rc.resume_id,
    rc.candidate_id,
    rc.chunk_index,
    rc.content,
    rc.metadata,
    1 - (rc.embedding <=> p_query_embedding) as similarity
  from public.resume_chunks rc
  where rc.organization_id = p_organization_id
    and (auth.role() = 'service_role' or public.is_org_member(rc.organization_id))
    and rc.embedding is not null
    and (p_candidate_id is null or rc.candidate_id = p_candidate_id)
  order by rc.embedding <=> p_query_embedding asc
  limit greatest(coalesce(p_match_count, 10), 1);
$$;

revoke all on function public.match_resume_chunks(uuid, vector(768), int, uuid) from public, anon;
grant execute on function public.match_resume_chunks(uuid, vector(768), int, uuid)
  to authenticated, service_role;

-- 6.2 Atomic Organization Bootstrap RPC (service_role only)
create or replace function public.bootstrap_organization_for_user(
  p_user_id uuid,
  p_email text,
  p_full_name text,
  p_organization_name text,
  p_slug text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org public.organizations%rowtype;
  v_existing_org_id uuid;
  v_existing_role text;
  v_base_slug text;
  v_candidate_slug text;
  v_attempt int := 0;
begin
  perform pg_advisory_xact_lock(hashtext(p_user_id::text));

  select om.organization_id, om.role
  into v_existing_org_id, v_existing_role
  from public.organization_members om
  where om.user_id = p_user_id
    and om.status = 'active'
  order by om.created_at asc
  limit 1;

  if found then
    select *
    into v_org
    from public.organizations o
    where o.id = v_existing_org_id;

    return jsonb_build_object(
      'organization', to_jsonb(v_org),
      'role', v_existing_role,
      'already_existed', true
    );
  end if;

  v_base_slug := nullif(
    trim(both '-' from regexp_replace(lower(coalesce(nullif(trim(p_slug), ''), p_organization_name)), '[^a-z0-9]+', '-', 'g')),
    ''
  );
  if v_base_slug is null then
    v_base_slug := 'workspace';
  end if;

  v_candidate_slug := v_base_slug;
  loop
    insert into public.organizations (name, slug)
    values (trim(p_organization_name), v_candidate_slug)
    on conflict (slug) do nothing
    returning * into v_org;

    exit when found;

    v_attempt := v_attempt + 1;
    if v_attempt > 5 then
      raise exception 'Failed to allocate unique organization slug';
    end if;
    v_candidate_slug := v_base_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
  end loop;

  insert into public.profiles (id, email, full_name, default_organization_id)
  values (
    p_user_id,
    p_email,
    nullif(trim(coalesce(p_full_name, '')), ''),
    v_org.id
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(excluded.full_name, public.profiles.full_name),
        default_organization_id = coalesce(public.profiles.default_organization_id, excluded.default_organization_id);

  insert into public.organization_members (organization_id, user_id, role, status)
  values (v_org.id, p_user_id, 'admin', 'active');

  insert into public.audit_logs (
    organization_id,
    actor_id,
    actor_type,
    action,
    entity_type,
    entity_id,
    details
  )
  values (
    v_org.id,
    p_user_id,
    'user',
    'organization.bootstrapped',
    'organization',
    v_org.id,
    jsonb_build_object(
      'organization_name', v_org.name,
      'slug', v_org.slug,
      'role', 'admin'
    )
  );

  return jsonb_build_object(
    'organization', to_jsonb(v_org),
    'role', 'admin',
    'already_existed', false
  );
end;
$$;

revoke all on function public.bootstrap_organization_for_user(uuid, text, text, text, text) from public, authenticated, anon;
grant execute on function public.bootstrap_organization_for_user(uuid, text, text, text, text) to service_role;
