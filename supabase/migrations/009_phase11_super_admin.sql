-- Phase 11: Platform Super Admin, Account Status, Platform Audit Logs & System Settings
-- Idempotent incremental migration.

begin;

-- 1. Extend public.profiles with super admin flag, account status, and activity timestamp.
alter table public.profiles
  add column if not exists is_super_admin boolean not null default false,
  add column if not exists account_status text not null default 'active',
  add column if not exists last_active_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'chk_profiles_account_status'
  ) then
    alter table public.profiles
      add constraint chk_profiles_account_status
      check (account_status in ('active', 'suspended'));
  end if;
end $$;

-- 2. Extend public.organizations with status ('active' | 'suspended').
alter table public.organizations
  add column if not exists status text not null default 'active';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.organizations'::regclass
      and conname = 'chk_organizations_status'
  ) then
    alter table public.organizations
      add constraint chk_organizations_status
      check (status in ('active', 'suspended'));
  end if;
end $$;

-- 3. Update protect_profile_sensitive_columns() so authenticated callers cannot set/modify
--    is_super_admin, account_status, or spoofed email on insert/update (only service_role may mutate them).
create or replace function public.protect_profile_sensitive_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'authenticated' then
    if tg_op = 'INSERT' then
      if new.is_super_admin is true then
        raise exception 'Cannot set protected profile column on insert: is_super_admin'
          using errcode = '42501';
      end if;

      if new.account_status is distinct from 'active' then
        raise exception 'Cannot set protected profile column on insert: account_status'
          using errcode = '42501';
      end if;

      if nullif(auth.jwt() ->> 'email', '') is not null
         and lower(coalesce(new.email, '')) is distinct from lower(auth.jwt() ->> 'email') then
        raise exception 'Profile email must match authenticated user email'
          using errcode = '42501';
      end if;

      if new.default_organization_id is not null
         and not public.is_org_member(new.default_organization_id) then
        raise exception 'default_organization_id must reference an active organization membership'
          using errcode = '42501';
      end if;

      return new;
    end if;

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

    if new.is_super_admin is distinct from old.is_super_admin then
      raise exception 'Cannot modify protected profile column: is_super_admin'
        using errcode = '42501';
    end if;

    if new.account_status is distinct from old.account_status then
      raise exception 'Cannot modify protected profile column: account_status'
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
  before insert or update on public.profiles
  for each row execute function public.protect_profile_sensitive_columns();

-- 3b. Prevent org admins/owners from modifying organizations.status (only service_role may suspend/reactivate).
create or replace function public.protect_organization_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'authenticated'
     and new.status is distinct from old.status then
    raise exception 'Cannot modify protected organization column: status'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_organizations_protect_status on public.organizations;
create trigger trg_organizations_protect_status
  before update on public.organizations
  for each row execute function public.protect_organization_status();

-- 4. Helper function checking platform super admin status.
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select p.is_super_admin
      from public.profiles p
      where p.id = auth.uid()
        and p.account_status = 'active'
    ),
    false
  );
$$;

revoke all on function public.is_super_admin() from public, anon;
grant execute on function public.is_super_admin() to authenticated;

-- 5. Platform-wide immutable audit log table.
create table if not exists public.platform_audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete set null,
  actor_id uuid,
  actor_email text,
  action text not null,
  target_type text not null,
  target_id text,
  outcome text not null default 'success'
    check (outcome in ('success', 'failure', 'denied')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_platform_audit_logs_created
  on public.platform_audit_logs (created_at desc);
create index if not exists idx_platform_audit_logs_action
  on public.platform_audit_logs (action);
create index if not exists idx_platform_audit_logs_org_created
  on public.platform_audit_logs (organization_id, created_at desc);

alter table public.platform_audit_logs enable row level security;

drop policy if exists "platform_audit_logs_super_admin_select" on public.platform_audit_logs;
create policy "platform_audit_logs_super_admin_select"
  on public.platform_audit_logs for select
  to authenticated
  using (public.is_super_admin());

-- 6. Singleton platform settings table (non-secret branding, maintenance mode, feature flags).
create table if not exists public.platform_settings (
  id text primary key default 'default' check (id = 'default'),
  platform_name text not null default 'HirePilot AI',
  branding_subtitle text not null default 'Talent Operations',
  maintenance_mode boolean not null default false,
  feature_flags jsonb not null default '{"rag_assistant":true,"ai_matching":true,"interview_scheduling":true,"evaluations":true}'::jsonb,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

insert into public.platform_settings (id)
values ('default')
on conflict (id) do nothing;

alter table public.platform_settings enable row level security;

drop policy if exists "platform_settings_authenticated_select" on public.platform_settings;
create policy "platform_settings_authenticated_select"
  on public.platform_settings for select
  to authenticated
  using (true);

commit;
