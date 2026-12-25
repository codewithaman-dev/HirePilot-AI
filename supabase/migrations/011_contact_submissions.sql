-- Persistent public contact form submissions.
-- Idempotent additive migration. Table is service_role-only (zero anon/authenticated
-- policies and explicit REVOKE ALL) so visitor messages are never exposed publicly.

create table if not exists public.contact_submissions (
    id uuid primary key default gen_random_uuid(),
    name text not null check (char_length(trim(name)) between 2 and 120),
    email text not null check (char_length(trim(email)) between 5 and 254),
    company text check (company is null or char_length(trim(company)) <= 120),
    message text not null check (char_length(trim(message)) between 10 and 2000),
    created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_contact_submissions_created_at
    on public.contact_submissions (created_at desc);

alter table public.contact_submissions enable row level security;

revoke all on table public.contact_submissions from anon, authenticated;
