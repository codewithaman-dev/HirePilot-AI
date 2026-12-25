-- Phase 7: Interviews, Calendar Integration, Approval Expiration, Hashing & Execution Tracking
-- Idempotent incremental migration extending public.approval_requests and public.interview_events.

begin;

-- 1. Extend public.approval_requests status check constraint to allow 'expired' and 'failed'.
do $$
declare
  rec record;
begin
  for rec in
    select conname
    from pg_constraint
    where conrelid = 'public.approval_requests'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.approval_requests drop constraint %I', rec.conname);
  end loop;
end $$;

alter table public.approval_requests
  add constraint chk_approval_requests_status
  check (status in ('pending', 'approved', 'rejected', 'executed', 'cancelled', 'expired', 'failed'));

alter table public.approval_requests
  add column if not exists job_id uuid references public.jobs(id) on delete set null,
  add column if not exists recipient text,
  add column if not exists proposed_start timestamptz,
  add column if not exists proposed_end timestamptz,
  add column if not exists expires_at timestamptz,
  add column if not exists payload_hash text,
  add column if not exists execution_result jsonb not null default '{}'::jsonb,
  add column if not exists execution_error text,
  add column if not exists executed_at timestamptz;

create index if not exists idx_approval_requests_org_status_expires
  on public.approval_requests (organization_id, status, expires_at);

-- 2. Extend public.interview_events with timezone, interviewer details, and calendar provider metadata.
alter table public.interview_events
  add column if not exists timezone text not null default 'UTC',
  add column if not exists interviewer_name text,
  add column if not exists interviewer_email text,
  add column if not exists calendar_provider text not null default 'demo_calendar',
  add column if not exists external_event_id text,
  add column if not exists external_event_url text,
  add column if not exists is_demo_event boolean not null default true;

create index if not exists idx_interview_events_org_window
  on public.interview_events (organization_id, scheduled_start, scheduled_end);

commit;
