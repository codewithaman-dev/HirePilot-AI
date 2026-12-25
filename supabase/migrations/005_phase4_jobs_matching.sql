-- ==============================================================================
-- HirePilot AI - Phase 4: Jobs Structured Requirements & Candidate Matching
-- Migration: 005_phase4_jobs_matching.sql
-- Target: Supabase PostgreSQL 15+ (idempotent incremental migration after 004)
-- ==============================================================================

begin;

-- ------------------------------------------------------------------------------
-- 1. Jobs Phase 4 Structured Requirements & Scoring Weights Columns
-- ------------------------------------------------------------------------------
-- Preserves status in ('draft', 'open', 'paused', 'closed', 'archived')
-- where 'open' corresponds to UI 'Active' for Phase 2 dashboard compatibility.
alter table public.jobs
  add column if not exists required_skills jsonb not null default '[]'::jsonb,
  add column if not exists preferred_skills jsonb not null default '[]'::jsonb,
  add column if not exists minimum_experience numeric(4, 1),
  add column if not exists education_requirements jsonb not null default '[]'::jsonb,
  add column if not exists responsibilities jsonb not null default '[]'::jsonb,
  add column if not exists scoring_weights jsonb not null default '{}'::jsonb,
  add column if not exists ai_analyzed_at timestamptz;

do $$
declare
  v_constraint_name text;
begin
  for v_constraint_name in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    join pg_attribute a on a.attrelid = t.oid and a.attnum = any(c.conkey)
    where n.nspname = 'public'
      and t.relname = 'jobs'
      and c.contype = 'c'
      and a.attname = 'minimum_experience'
  loop
    execute format('alter table public.jobs drop constraint if exists %I', v_constraint_name);
  end loop;
end;
$$;

alter table public.jobs
  add constraint chk_jobs_minimum_experience
  check (minimum_experience is null or (minimum_experience >= 0 and minimum_experience <= 60));

create index if not exists idx_jobs_org_created
  on public.jobs (organization_id, created_at desc);

create index if not exists idx_jobs_org_required_skills_gin
  on public.jobs using gin (required_skills);

create index if not exists idx_jobs_org_preferred_skills_gin
  on public.jobs using gin (preferred_skills);

-- ------------------------------------------------------------------------------
-- 2. Candidate Job Matches Phase 4 Explainable Scoring Columns & Upsert Key
-- ------------------------------------------------------------------------------
alter table public.candidate_job_matches
  add column if not exists scoring_version text not null default 'v1.0',
  add column if not exists required_skills_matched jsonb not null default '[]'::jsonb,
  add column if not exists missing_required_skills jsonb not null default '[]'::jsonb,
  add column if not exists preferred_skills_matched jsonb not null default '[]'::jsonb,
  add column if not exists experience_evidence jsonb not null default '[]'::jsonb,
  add column if not exists strengths jsonb not null default '[]'::jsonb,
  add column if not exists gaps jsonb not null default '[]'::jsonb,
  add column if not exists explanation text,
  add column if not exists semantic_similarity numeric(5, 4),
  add column if not exists weights_snapshot jsonb not null default '{}'::jsonb,
  add column if not exists matched_at timestamptz not null default now();

do $$
declare
  v_constraint_name text;
begin
  for v_constraint_name in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    join pg_attribute a on a.attrelid = t.oid and a.attnum = any(c.conkey)
    where n.nspname = 'public'
      and t.relname = 'candidate_job_matches'
      and c.contype = 'c'
      and a.attname = 'semantic_similarity'
  loop
    execute format('alter table public.candidate_job_matches drop constraint if exists %I', v_constraint_name);
  end loop;
end;
$$;

alter table public.candidate_job_matches
  add constraint chk_candidate_job_matches_semantic_similarity
  check (semantic_similarity is null or (semantic_similarity >= 0 and semantic_similarity <= 1));

-- Deduplicate any pre-existing duplicate (organization_id, job_id, candidate_id)
-- rows before enforcing the unique upsert constraint, keeping the most recent.
delete from public.candidate_job_matches cjm
using (
  select id
  from (
    select
      id,
      row_number() over (
        partition by organization_id, job_id, candidate_id
        order by coalesce(matched_at, updated_at, created_at) desc,
                 updated_at desc,
                 created_at desc,
                 id desc
      ) as rn
    from public.candidate_job_matches
  ) ranked
  where ranked.rn > 1
) dup
where cjm.id = dup.id;

do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'candidate_job_matches'
      and c.conname = 'uq_candidate_job_matches_org_job_cand'
  ) then
    alter table public.candidate_job_matches
      add constraint uq_candidate_job_matches_org_job_cand
      unique (organization_id, job_id, candidate_id);
  end if;
end;
$$;

create index if not exists idx_candidate_job_matches_org_job_matched
  on public.candidate_job_matches (organization_id, job_id, matched_at desc);

commit;
