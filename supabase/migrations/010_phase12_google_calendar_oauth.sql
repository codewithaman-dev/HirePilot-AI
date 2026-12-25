-- Phase 12: Secure per-organization Google Calendar OAuth 2.0 integration.
-- Idempotent migration. Both tables are service_role-only (zero authenticated policies)
-- so encrypted tokens and OAuth CSRF state hashes are never exposed to clients.

create table if not exists public.calendar_connections (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references public.organizations(id) on delete cascade,
    provider text not null default 'google_calendar'
        check (provider in ('google_calendar')),
    connected_by uuid references public.profiles(id) on delete set null,
    calendar_id text not null default 'primary',
    calendar_email text,
    encrypted_access_token text not null,
    encrypted_refresh_token text not null,
    token_expires_at timestamptz,
    scopes text[] not null default '{}',
    status text not null default 'active'
        check (status in ('active', 'revoked', 'error')),
    last_error text,
    created_at timestamptz not null default timezone('utc', now()),
    updated_at timestamptz not null default timezone('utc', now()),
    unique (organization_id, provider)
);

create index if not exists idx_calendar_connections_org
    on public.calendar_connections (organization_id);

create table if not exists public.calendar_oauth_states (
    state_hash text primary key,
    organization_id uuid not null references public.organizations(id) on delete cascade,
    user_id uuid not null references public.profiles(id) on delete cascade,
    expires_at timestamptz not null,
    created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_calendar_oauth_states_expires
    on public.calendar_oauth_states (expires_at);

alter table public.calendar_connections enable row level security;
alter table public.calendar_oauth_states enable row level security;

-- Lock down explicitly: revoke direct table privileges from anon/authenticated
-- so all access goes through backend service_role endpoints only.
revoke all on table public.calendar_connections from anon, authenticated;
revoke all on table public.calendar_oauth_states from anon, authenticated;

do $$
begin
    if exists (
        select 1
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'set_updated_at'
    ) then
        drop trigger if exists trg_calendar_connections_updated_at on public.calendar_connections;
        create trigger trg_calendar_connections_updated_at
            before update on public.calendar_connections
            for each row execute function public.set_updated_at();
    end if;
end
$$;
