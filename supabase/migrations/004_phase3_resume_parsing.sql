-- ==============================================================================
-- HirePilot AI - Phase 3: Resume Parsing, Extraction Metadata & Private Storage
-- Migration: 004_phase3_resume_parsing.sql
-- Target: Supabase PostgreSQL 15+ (idempotent incremental migration after 003)
-- ==============================================================================

begin;

-- ------------------------------------------------------------------------------
-- 1. Candidates Phase 3 Extraction & Profile Columns
-- ------------------------------------------------------------------------------
-- Protected/sensitive personal attributes remain strictly excluded.
alter table public.candidates
  add column if not exists projects jsonb not null default '[]'::jsonb,
  add column if not exists certifications jsonb not null default '[]'::jsonb,
  add column if not exists linkedin_url text,
  add column if not exists github_url text,
  add column if not exists portfolio_url text,
  add column if not exists field_confidence jsonb not null default '{}'::jsonb,
  add column if not exists extraction_notes jsonb not null default '[]'::jsonb;

create index if not exists idx_candidates_org_skills_gin
  on public.candidates using gin (skills);

create index if not exists idx_candidates_org_name
  on public.candidates (organization_id, lower(full_name));

-- ------------------------------------------------------------------------------
-- 2. Resumes Phase 3 Processing & Extraction Metadata Columns
-- ------------------------------------------------------------------------------
-- Keeps parse_status in ('pending', 'processing', 'parsed', 'failed') for full
-- compatibility with Phase 1/2 constraints, dashboard queries, and demo seed.
alter table public.resumes
  add column if not exists error_message text,
  add column if not exists error_code text,
  add column if not exists extraction_method text,
  add column if not exists is_scanned boolean not null default false,
  add column if not exists ocr_attempted boolean not null default false,
  add column if not exists ocr_status text,
  add column if not exists page_count integer,
  add column if not exists char_count integer,
  add column if not exists confidence_score numeric(4, 3),
  add column if not exists processing_started_at timestamptz,
  add column if not exists processing_completed_at timestamptz,
  add column if not exists retry_count integer not null default 0;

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
      and t.relname = 'resumes'
      and c.contype = 'c'
      and a.attname in (
        'extraction_method',
        'ocr_status',
        'page_count',
        'char_count',
        'confidence_score',
        'retry_count'
      )
  loop
    execute format('alter table public.resumes drop constraint if exists %I', v_constraint_name);
  end loop;
end;
$$;

alter table public.resumes
  add constraint chk_resumes_extraction_method
    check (extraction_method is null or extraction_method in ('pypdf', 'python_docx', 'ocr', 'none')),
  add constraint chk_resumes_ocr_status
    check (ocr_status is null or ocr_status in ('not_needed', 'succeeded', 'unavailable', 'failed')),
  add constraint chk_resumes_page_count
    check (page_count is null or page_count >= 0),
  add constraint chk_resumes_char_count
    check (char_count is null or char_count >= 0),
  add constraint chk_resumes_confidence_score
    check (confidence_score is null or (confidence_score >= 0 and confidence_score <= 1)),
  add constraint chk_resumes_retry_count
    check (retry_count >= 0);

create index if not exists idx_resumes_org_status_created
  on public.resumes (organization_id, parse_status, created_at desc);

create index if not exists idx_resumes_org_created
  on public.resumes (organization_id, created_at desc);

-- ------------------------------------------------------------------------------
-- 3. Role & Storage Path Helper Functions
-- ------------------------------------------------------------------------------
create or replace function public.can_write_org_data(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_org_role(
    p_organization_id,
    array['owner', 'admin', 'recruiter', 'hiring_manager']
  );
$$;

create or replace function public.is_org_admin_or_recruiter(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_org_role(
    p_organization_id,
    array['owner', 'admin', 'recruiter']
  );
$$;

create or replace function public.storage_object_org_id(p_object_name text)
returns uuid
language sql
immutable
set search_path = public, storage
as $$
  select case
    when (storage.foldername(p_object_name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then ((storage.foldername(p_object_name))[1])::uuid
    else null
  end;
$$;

revoke all on function public.can_write_org_data(uuid) from public, anon;
grant execute on function public.can_write_org_data(uuid) to authenticated, service_role;

revoke all on function public.is_org_admin_or_recruiter(uuid) from public, anon;
grant execute on function public.is_org_admin_or_recruiter(uuid) to authenticated, service_role;

revoke all on function public.storage_object_org_id(text) from public, anon;
grant execute on function public.storage_object_org_id(text) to authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 4. Private 'resumes' Storage Bucket & Tenant-Isolated RLS Policies
-- ------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'resumes',
  'resumes',
  false,
  10485760,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update
  set name = excluded.name,
      public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "resumes_storage_select" on storage.objects;
create policy "resumes_storage_select"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'resumes'
    and public.storage_object_org_id(name) is not null
    and public.is_org_member(public.storage_object_org_id(name))
  );

drop policy if exists "resumes_storage_insert" on storage.objects;
create policy "resumes_storage_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'resumes'
    and public.storage_object_org_id(name) is not null
    and public.can_write_org_data(public.storage_object_org_id(name))
  );

drop policy if exists "resumes_storage_update" on storage.objects;
create policy "resumes_storage_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'resumes'
    and public.storage_object_org_id(name) is not null
    and public.can_write_org_data(public.storage_object_org_id(name))
  )
  with check (
    bucket_id = 'resumes'
    and public.storage_object_org_id(name) is not null
    and public.can_write_org_data(public.storage_object_org_id(name))
  );

drop policy if exists "resumes_storage_delete" on storage.objects;
create policy "resumes_storage_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'resumes'
    and public.storage_object_org_id(name) is not null
    and public.is_org_admin_or_recruiter(public.storage_object_org_id(name))
  );

commit;
