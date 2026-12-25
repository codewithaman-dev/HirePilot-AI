-- ==============================================================================
-- HirePilot AI - Phase 2: Auth, Onboarding, Roles & Pipeline Stage
-- Migration: 002_phase2_auth_onboarding_roles.sql
-- Target: Supabase PostgreSQL 15+ (idempotent incremental migration after 001)
-- ==============================================================================

begin;

-- ------------------------------------------------------------------------------
-- 1. Organization Member Roles (Add 'owner')
-- ------------------------------------------------------------------------------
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
      and t.relname = 'organization_members'
      and c.contype = 'c'
      and a.attname = 'role'
  loop
    execute format('alter table public.organization_members drop constraint if exists %I', v_constraint_name);
  end loop;
end;
$$;

alter table public.organization_members
  add constraint chk_organization_members_role
  check (role in ('owner', 'admin', 'recruiter', 'hiring_manager', 'viewer'));

-- ------------------------------------------------------------------------------
-- 2. Organizations Onboarding Columns
-- ------------------------------------------------------------------------------
alter table public.organizations
  add column if not exists organization_type text,
  add column if not exists team_size text;

-- ------------------------------------------------------------------------------
-- 3. Profiles Onboarding Columns & Backfill
-- ------------------------------------------------------------------------------
alter table public.profiles
  add column if not exists role_in_organization text,
  add column if not exists onboarding_completed boolean not null default false,
  add column if not exists onboarding_completed_at timestamptz;

update public.profiles p
set
  onboarding_completed = true,
  onboarding_completed_at = coalesce(p.onboarding_completed_at, now())
where p.onboarding_completed = false
  and exists (
    select 1
    from public.organization_members om
    where om.user_id = p.id
      and om.status = 'active'
  );

-- ------------------------------------------------------------------------------
-- 4. Candidates Pipeline Stage
-- ------------------------------------------------------------------------------
alter table public.candidates
  add column if not exists pipeline_stage text not null default 'new';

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
      and t.relname = 'candidates'
      and c.contype = 'c'
      and a.attname = 'pipeline_stage'
  loop
    execute format('alter table public.candidates drop constraint if exists %I', v_constraint_name);
  end loop;
end;
$$;

alter table public.candidates
  add constraint chk_candidates_pipeline_stage
  check (pipeline_stage in ('new', 'parsed', 'matched', 'interviewing', 'offer', 'hired', 'rejected'));

create index if not exists idx_candidates_org_stage
  on public.candidates (organization_id, pipeline_stage);

-- ------------------------------------------------------------------------------
-- 5. Updated RBAC Helper Functions
-- ------------------------------------------------------------------------------
create or replace function public.is_org_admin(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_org_role(p_organization_id, array['owner', 'admin']);
$$;

create or replace function public.is_org_owner(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_org_role(p_organization_id, array['owner']);
$$;

revoke all on function public.is_org_admin(uuid) from public, anon;
grant execute on function public.is_org_admin(uuid) to authenticated, service_role;

revoke all on function public.is_org_owner(uuid) from public, anon;
grant execute on function public.is_org_owner(uuid) to authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 6. Updated Row Level Security (RLS) Policies
-- ------------------------------------------------------------------------------

-- 6.1 Organization Members:
--   - owner and admin can manage non-owner memberships
--   - only owner can insert, update, or delete owner memberships (prevents admin privilege escalation)
drop policy if exists "organization_members_insert_admin" on public.organization_members;
create policy "organization_members_insert_admin"
  on public.organization_members for insert
  to authenticated
  with check (
    (role <> 'owner' and public.is_org_admin(organization_id))
    or (role = 'owner' and public.is_org_owner(organization_id))
  );

drop policy if exists "organization_members_update_admin" on public.organization_members;
create policy "organization_members_update_admin"
  on public.organization_members for update
  to authenticated
  using (
    (role <> 'owner' and public.is_org_admin(organization_id))
    or public.is_org_owner(organization_id)
  )
  with check (
    (role <> 'owner' and public.is_org_admin(organization_id))
    or public.is_org_owner(organization_id)
  );

drop policy if exists "organization_members_delete_admin" on public.organization_members;
create policy "organization_members_delete_admin"
  on public.organization_members for delete
  to authenticated
  using (
    (role <> 'owner' and public.is_org_admin(organization_id))
    or public.is_org_owner(organization_id)
  );

-- 6.2 Candidates (write: owner/admin/recruiter/hiring_manager; delete: owner/admin/recruiter; viewer: read-only)
drop policy if exists "candidates_org_insert" on public.candidates;
create policy "candidates_org_insert"
  on public.candidates for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']));

drop policy if exists "candidates_org_update" on public.candidates;
create policy "candidates_org_update"
  on public.candidates for update
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']));

drop policy if exists "candidates_org_delete" on public.candidates;
create policy "candidates_org_delete"
  on public.candidates for delete
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter']));

-- 6.3 Resumes (write: owner/admin/recruiter/hiring_manager; delete: owner/admin/recruiter; viewer: read-only)
drop policy if exists "resumes_org_insert" on public.resumes;
create policy "resumes_org_insert"
  on public.resumes for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']));

drop policy if exists "resumes_org_update" on public.resumes;
create policy "resumes_org_update"
  on public.resumes for update
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']));

drop policy if exists "resumes_org_delete" on public.resumes;
create policy "resumes_org_delete"
  on public.resumes for delete
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter']));

-- 6.4 Jobs (write: owner/admin/recruiter/hiring_manager; delete: owner/admin/recruiter; viewer: read-only)
drop policy if exists "jobs_org_insert" on public.jobs;
create policy "jobs_org_insert"
  on public.jobs for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']));

drop policy if exists "jobs_org_update" on public.jobs;
create policy "jobs_org_update"
  on public.jobs for update
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']));

drop policy if exists "jobs_org_delete" on public.jobs;
create policy "jobs_org_delete"
  on public.jobs for delete
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter']));

-- 6.5 Candidate Job Matches (write: owner/admin/recruiter/hiring_manager; delete: owner/admin/recruiter; viewer: read-only)
drop policy if exists "candidate_job_matches_org_insert" on public.candidate_job_matches;
create policy "candidate_job_matches_org_insert"
  on public.candidate_job_matches for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']));

drop policy if exists "candidate_job_matches_org_update" on public.candidate_job_matches;
create policy "candidate_job_matches_org_update"
  on public.candidate_job_matches for update
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']));

drop policy if exists "candidate_job_matches_org_delete" on public.candidate_job_matches;
create policy "candidate_job_matches_org_delete"
  on public.candidate_job_matches for delete
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter']));

-- 6.6 Resume Chunks (write: owner/admin/recruiter/hiring_manager; delete: owner/admin/recruiter; viewer: read-only)
drop policy if exists "resume_chunks_org_insert" on public.resume_chunks;
create policy "resume_chunks_org_insert"
  on public.resume_chunks for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']));

drop policy if exists "resume_chunks_org_update" on public.resume_chunks;
create policy "resume_chunks_org_update"
  on public.resume_chunks for update
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']));

drop policy if exists "resume_chunks_org_delete" on public.resume_chunks;
create policy "resume_chunks_org_delete"
  on public.resume_chunks for delete
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter']));

-- 6.7 Approval Requests (write: owner/admin/recruiter/hiring_manager; delete: owner/admin; viewer: read-only)
drop policy if exists "approval_requests_org_insert" on public.approval_requests;
create policy "approval_requests_org_insert"
  on public.approval_requests for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']));

drop policy if exists "approval_requests_org_update" on public.approval_requests;
create policy "approval_requests_org_update"
  on public.approval_requests for update
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']));

drop policy if exists "approval_requests_org_delete" on public.approval_requests;
create policy "approval_requests_org_delete"
  on public.approval_requests for delete
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']));

-- 6.8 Interview Events (write: owner/admin/recruiter/hiring_manager; delete: owner/admin/recruiter; viewer: read-only)
drop policy if exists "interview_events_org_insert" on public.interview_events;
create policy "interview_events_org_insert"
  on public.interview_events for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']));

drop policy if exists "interview_events_org_update" on public.interview_events;
create policy "interview_events_org_update"
  on public.interview_events for update
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']));

drop policy if exists "interview_events_org_delete" on public.interview_events;
create policy "interview_events_org_delete"
  on public.interview_events for delete
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter']));

-- 6.9 Agent Runs (write: owner/admin or backend service_role; viewer/recruiter/hiring_manager: read-only)
drop policy if exists "agent_runs_org_insert" on public.agent_runs;
create policy "agent_runs_org_insert"
  on public.agent_runs for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['owner', 'admin']));

drop policy if exists "agent_runs_org_update" on public.agent_runs;
create policy "agent_runs_org_update"
  on public.agent_runs for update
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']))
  with check (public.has_org_role(organization_id, array['owner', 'admin']));

drop policy if exists "agent_runs_org_delete" on public.agent_runs;
create policy "agent_runs_org_delete"
  on public.agent_runs for delete
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']));

-- 6.10 Agent Tool Logs (write: owner/admin or backend service_role)
drop policy if exists "agent_tool_logs_org_insert" on public.agent_tool_logs;
create policy "agent_tool_logs_org_insert"
  on public.agent_tool_logs for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['owner', 'admin']));

drop policy if exists "agent_tool_logs_org_update" on public.agent_tool_logs;
create policy "agent_tool_logs_org_update"
  on public.agent_tool_logs for update
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']))
  with check (public.has_org_role(organization_id, array['owner', 'admin']));

drop policy if exists "agent_tool_logs_org_delete" on public.agent_tool_logs;
create policy "agent_tool_logs_org_delete"
  on public.agent_tool_logs for delete
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']));

-- 6.11 Evaluation Runs (write: owner/admin or backend service_role)
drop policy if exists "evaluation_runs_org_insert" on public.evaluation_runs;
create policy "evaluation_runs_org_insert"
  on public.evaluation_runs for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['owner', 'admin']));

drop policy if exists "evaluation_runs_org_update" on public.evaluation_runs;
create policy "evaluation_runs_org_update"
  on public.evaluation_runs for update
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']))
  with check (public.has_org_role(organization_id, array['owner', 'admin']));

drop policy if exists "evaluation_runs_org_delete" on public.evaluation_runs;
create policy "evaluation_runs_org_delete"
  on public.evaluation_runs for delete
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']));

-- 6.12 Evaluation Cases (write: owner/admin or backend service_role)
drop policy if exists "evaluation_cases_org_insert" on public.evaluation_cases;
create policy "evaluation_cases_org_insert"
  on public.evaluation_cases for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['owner', 'admin']));

drop policy if exists "evaluation_cases_org_update" on public.evaluation_cases;
create policy "evaluation_cases_org_update"
  on public.evaluation_cases for update
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']))
  with check (public.has_org_role(organization_id, array['owner', 'admin']));

drop policy if exists "evaluation_cases_org_delete" on public.evaluation_cases;
create policy "evaluation_cases_org_delete"
  on public.evaluation_cases for delete
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']));

-- ------------------------------------------------------------------------------
-- 7. Updated Atomic Organization Bootstrap RPC (service_role only)
-- ------------------------------------------------------------------------------
drop function if exists public.bootstrap_organization_for_user(uuid, text, text, text, text);

create or replace function public.bootstrap_organization_for_user(
  p_user_id uuid,
  p_email text,
  p_full_name text,
  p_organization_name text,
  p_slug text default null,
  p_organization_type text default null,
  p_team_size text default null,
  p_role_in_organization text default null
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
  v_existing_role_in_org text;
  v_base_slug text;
  v_candidate_slug text;
  v_org_type text;
  v_team_size text;
  v_role_in_org text;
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
    update public.profiles p
    set
      onboarding_completed = true,
      onboarding_completed_at = coalesce(p.onboarding_completed_at, now()),
      default_organization_id = coalesce(p.default_organization_id, v_existing_org_id)
    where p.id = p_user_id
      and (
        p.onboarding_completed is distinct from true
        or p.onboarding_completed_at is null
        or p.default_organization_id is null
      );

    select p.role_in_organization
    into v_existing_role_in_org
    from public.profiles p
    where p.id = p_user_id;

    select *
    into v_org
    from public.organizations o
    where o.id = v_existing_org_id;

    return jsonb_build_object(
      'organization', to_jsonb(v_org),
      'role', v_existing_role,
      'onboarding_completed', true,
      'role_in_organization', v_existing_role_in_org,
      'already_existed', true
    );
  end if;

  v_org_type := nullif(trim(coalesce(p_organization_type, '')), '');
  v_team_size := nullif(trim(coalesce(p_team_size, '')), '');
  v_role_in_org := nullif(trim(coalesce(p_role_in_organization, '')), '');

  v_base_slug := nullif(
    trim(both '-' from regexp_replace(lower(coalesce(nullif(trim(p_slug), ''), p_organization_name)), '[^a-z0-9]+', '-', 'g')),
    ''
  );
  if v_base_slug is null then
    v_base_slug := 'workspace';
  end if;

  v_candidate_slug := v_base_slug;
  loop
    insert into public.organizations (name, slug, organization_type, team_size)
    values (trim(p_organization_name), v_candidate_slug, v_org_type, v_team_size)
    on conflict (slug) do nothing
    returning * into v_org;

    exit when found;

    v_attempt := v_attempt + 1;
    if v_attempt > 5 then
      raise exception 'Failed to allocate unique organization slug';
    end if;
    v_candidate_slug := v_base_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
  end loop;

  insert into public.profiles (
    id,
    email,
    full_name,
    role_in_organization,
    onboarding_completed,
    onboarding_completed_at,
    default_organization_id
  )
  values (
    p_user_id,
    p_email,
    nullif(trim(coalesce(p_full_name, '')), ''),
    v_role_in_org,
    true,
    now(),
    v_org.id
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(excluded.full_name, public.profiles.full_name),
        role_in_organization = coalesce(excluded.role_in_organization, public.profiles.role_in_organization),
        onboarding_completed = true,
        onboarding_completed_at = coalesce(public.profiles.onboarding_completed_at, excluded.onboarding_completed_at),
        default_organization_id = coalesce(public.profiles.default_organization_id, excluded.default_organization_id);

  insert into public.organization_members (organization_id, user_id, role, status)
  values (v_org.id, p_user_id, 'owner', 'active');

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
      'organization_type', v_org.organization_type,
      'team_size', v_org.team_size,
      'role', 'owner',
      'role_in_organization', v_role_in_org
    )
  );

  return jsonb_build_object(
    'organization', to_jsonb(v_org),
    'role', 'owner',
    'onboarding_completed', true,
    'role_in_organization', v_role_in_org,
    'already_existed', false
  );
end;
$$;

revoke all on function public.bootstrap_organization_for_user(uuid, text, text, text, text, text, text, text) from public, authenticated, anon;
grant execute on function public.bootstrap_organization_for_user(uuid, text, text, text, text, text, text, text) to service_role;

commit;
