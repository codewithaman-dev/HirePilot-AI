-- ==============================================================================
-- HirePilot AI - Phase 2: RLS & Trigger Hardening
-- Migration: 003_phase2_rls_hardening.sql
-- Target: Supabase PostgreSQL 15+ (idempotent incremental migration after 002)
-- ==============================================================================

begin;

-- ------------------------------------------------------------------------------
-- 1. Backfill Phase 1 Organizations: Promote Earliest Active Admin -> Owner
-- ------------------------------------------------------------------------------
-- For any organization that currently has zero active 'owner' rows, promote
-- its earliest active 'admin' (by created_at asc, id asc) to 'owner'.
with orgs_without_owner as (
  select o.id as organization_id
  from public.organizations o
  where not exists (
    select 1
    from public.organization_members om
    where om.organization_id = o.id
      and om.role = 'owner'
      and om.status = 'active'
  )
),
earliest_admin as (
  select distinct on (om.organization_id)
    om.id
  from public.organization_members om
  join orgs_without_owner owo on owo.organization_id = om.organization_id
  where om.role = 'admin'
    and om.status = 'active'
  order by om.organization_id, om.created_at asc, om.id asc
)
update public.organization_members om
set role = 'owner'
from earliest_admin ea
where om.id = ea.id;

-- ------------------------------------------------------------------------------
-- 2. Fix profiles_select_shared_org for Active & Invited Co-Members
-- ------------------------------------------------------------------------------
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
        and om.status in ('active', 'invited')
        and om.organization_id in (select public.user_organization_ids())
    )
  );

-- ------------------------------------------------------------------------------
-- 3. Protect Sensitive Profiles Columns from PostgREST Self-Tampering
-- ------------------------------------------------------------------------------
create or replace function public.protect_profile_sensitive_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'authenticated' then
    if new.email is distinct from old.email then
      raise exception 'Cannot modify protected profile column: email'
        using errcode = '42501';
    end if;

    if new.onboarding_completed is distinct from old.onboarding_completed then
      raise exception 'Cannot modify protected profile column: onboarding_completed'
        using errcode = '42501';
    end if;

    if new.onboarding_completed_at is distinct from old.onboarding_completed_at then
      raise exception 'Cannot modify protected profile column: onboarding_completed_at'
        using errcode = '42501';
    end if;

    if new.default_organization_id is not null
       and not public.is_org_member(new.default_organization_id) then
      raise exception 'default_organization_id must reference an active organization membership'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_profiles_protect_sensitive_columns on public.profiles;
create trigger trg_profiles_protect_sensitive_columns
  before update on public.profiles
  for each row execute function public.protect_profile_sensitive_columns();

-- ------------------------------------------------------------------------------
-- 4. Atomic Last-Active-Owner DB Trigger on organization_members
-- ------------------------------------------------------------------------------
create or replace function public.protect_last_active_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.role = 'owner' and old.status = 'active' then
    if tg_op = 'DELETE' then
      perform pg_advisory_xact_lock(hashtext(old.organization_id::text));

      -- Allow ON DELETE CASCADE when the parent organization itself is deleted.
      if exists (
        select 1
        from public.organizations o
        where o.id = old.organization_id
      ) and not exists (
        select 1
        from public.organization_members om
        where om.organization_id = old.organization_id
          and om.id <> old.id
          and om.role = 'owner'
          and om.status = 'active'
      ) then
        raise exception 'Cannot delete the last active owner of organization %', old.organization_id
          using errcode = 'P0001';
      end if;
    elsif tg_op = 'UPDATE' then
      if new.role <> 'owner'
         or new.status <> 'active'
         or new.organization_id <> old.organization_id then
        perform pg_advisory_xact_lock(hashtext(old.organization_id::text));

        if not exists (
          select 1
          from public.organization_members om
          where om.organization_id = old.organization_id
            and om.id <> old.id
            and om.role = 'owner'
            and om.status = 'active'
        ) then
          raise exception 'Cannot demote or suspend the last active owner of organization %', old.organization_id
            using errcode = 'P0001';
        end if;
      end if;
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_organization_members_protect_last_owner on public.organization_members;
create trigger trg_organization_members_protect_last_owner
  before update or delete on public.organization_members
  for each row execute function public.protect_last_active_owner();

-- ------------------------------------------------------------------------------
-- 5. Reconcile 3-Way RBAC Matrix in SQL RLS Policies
-- ------------------------------------------------------------------------------

-- 5.1 Jobs: write owner/admin/recruiter; delete owner/admin; hiring_manager & viewer read-only
drop policy if exists "jobs_org_insert" on public.jobs;
create policy "jobs_org_insert"
  on public.jobs for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter']));

drop policy if exists "jobs_org_update" on public.jobs;
create policy "jobs_org_update"
  on public.jobs for update
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter']));

drop policy if exists "jobs_org_delete" on public.jobs;
create policy "jobs_org_delete"
  on public.jobs for delete
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']));

-- 5.2 Approval Requests: insert owner/admin/recruiter; update (review) owner/admin/recruiter/hiring_manager; delete owner/admin
drop policy if exists "approval_requests_org_insert" on public.approval_requests;
create policy "approval_requests_org_insert"
  on public.approval_requests for insert
  to authenticated
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter']));

drop policy if exists "approval_requests_org_update" on public.approval_requests;
create policy "approval_requests_org_update"
  on public.approval_requests for update
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'recruiter', 'hiring_manager']));

-- 5.3 Candidate Job Matches: delete owner/admin
drop policy if exists "candidate_job_matches_org_delete" on public.candidate_job_matches;
create policy "candidate_job_matches_org_delete"
  on public.candidate_job_matches for delete
  to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']));

commit;
