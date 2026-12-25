-- ==============================================================================
-- HirePilot AI - Phase 5: RAG Vector Indexing & Grounded AI Assistant
-- Migration: 006_phase5_rag_assistant.sql
-- Target: Supabase PostgreSQL 15+ (idempotent incremental migration after 005)
-- ==============================================================================

begin;

-- ------------------------------------------------------------------------------
-- 1. Extend public.resume_chunks for Phase 5 Embedding Metadata & Tracking
-- ------------------------------------------------------------------------------
alter table public.resume_chunks
  add column if not exists embedding_model text,
  add column if not exists embedding_dimensions integer
    check (embedding_dimensions is null or embedding_dimensions > 0),
  add column if not exists token_count integer
    check (token_count is null or token_count >= 0),
  add column if not exists content_hash text,
  add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_resume_chunks_org_resume
  on public.resume_chunks (organization_id, resume_id);

create index if not exists idx_resume_chunks_embedding_model
  on public.resume_chunks (organization_id, embedding_model);

drop trigger if exists trg_resume_chunks_updated_at on public.resume_chunks;
create trigger trg_resume_chunks_updated_at
  before update on public.resume_chunks
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 2. Extend public.resumes for Phase 5 RAG Indexing Lifecycle
-- ------------------------------------------------------------------------------
alter table public.resumes
  add column if not exists rag_status text not null default 'not_indexed'
    check (rag_status in ('not_indexed', 'indexing', 'indexed', 'failed')),
  add column if not exists rag_chunk_count integer not null default 0
    check (rag_chunk_count >= 0),
  add column if not exists rag_indexed_at timestamptz,
  add column if not exists rag_embedding_model text,
  add column if not exists rag_embedding_dimensions integer
    check (rag_embedding_dimensions is null or rag_embedding_dimensions > 0),
  add column if not exists rag_error text;

-- ------------------------------------------------------------------------------
-- 3. Upgrade public.match_resume_chunks RPC (Tenant-Isolated + Filtered Search)
-- ------------------------------------------------------------------------------
-- Drop legacy 4-arg overload and any prior 7-arg definition before recreating.
drop function if exists public.match_resume_chunks(uuid, vector(768), int, uuid);
drop function if exists public.match_resume_chunks(
  uuid,
  vector(768),
  int,
  uuid,
  uuid,
  double precision,
  text[]
);

create or replace function public.match_resume_chunks(
  p_organization_id uuid,
  p_query_embedding vector(768),
  p_match_count int default 10,
  p_candidate_id uuid default null,
  p_resume_id uuid default null,
  p_min_similarity double precision default 0.0,
  p_skills text[] default null
)
returns table (
  id uuid,
  organization_id uuid,
  resume_id uuid,
  candidate_id uuid,
  chunk_index integer,
  content text,
  metadata jsonb,
  embedding_model text,
  embedding_dimensions integer,
  candidate_name text,
  candidate_title text,
  resume_file_name text,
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
    rc.embedding_model,
    rc.embedding_dimensions,
    c.full_name as candidate_name,
    c.current_title as candidate_title,
    r.file_name as resume_file_name,
    (1 - (rc.embedding <=> p_query_embedding))::double precision as similarity
  from public.resume_chunks rc
  left join public.candidates c
    on c.id = rc.candidate_id
   and c.organization_id = rc.organization_id
  left join public.resumes r
    on r.id = rc.resume_id
   and r.organization_id = rc.organization_id
  where rc.organization_id = p_organization_id
    and (auth.role() = 'service_role' or public.is_org_member(rc.organization_id))
    and rc.embedding is not null
    and (p_candidate_id is null or rc.candidate_id = p_candidate_id)
    and (p_resume_id is null or rc.resume_id = p_resume_id)
    and (1 - (rc.embedding <=> p_query_embedding)) >= coalesce(p_min_similarity, 0.0)
    and (
      p_skills is null
      or not exists (
        select 1
        from unnest(p_skills) as s(token)
        where length(trim(coalesce(s.token, ''))) > 0
      )
      or exists (
        select 1
        from unnest(p_skills) as s(token)
        where length(trim(coalesce(s.token, ''))) > 0
          and (
            position(lower(trim(s.token)) in lower(rc.content)) > 0
            or (
              jsonb_typeof(c.skills) = 'array'
              and exists (
                select 1
                from jsonb_array_elements_text(c.skills) as cs(skill)
                where position(lower(trim(s.token)) in lower(cs.skill)) > 0
              )
            )
          )
      )
    )
  order by rc.embedding <=> p_query_embedding asc
  limit least(greatest(coalesce(p_match_count, 10), 1), 50);
$$;

revoke all on function public.match_resume_chunks(
  uuid,
  vector(768),
  int,
  uuid,
  uuid,
  double precision,
  text[]
) from public, anon;

grant execute on function public.match_resume_chunks(
  uuid,
  vector(768),
  int,
  uuid,
  uuid,
  double precision,
  text[]
) to authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 4. Assistant Conversations & Messages (Org-Scoped, Owner-Isolated)
-- ------------------------------------------------------------------------------
create table if not exists public.assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New chat'
    check (char_length(trim(title)) between 1 and 200),
  context_candidate_id uuid references public.candidates(id) on delete set null,
  context_job_id uuid references public.jobs(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_assistant_conversations_org_user_updated
  on public.assistant_conversations (organization_id, user_id, updated_at desc);

drop trigger if exists trg_assistant_conversations_updated_at on public.assistant_conversations;
create trigger trg_assistant_conversations_updated_at
  before update on public.assistant_conversations
  for each row execute function public.set_updated_at();

create table if not exists public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.assistant_conversations(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  citations jsonb not null default '[]'::jsonb,
  retrieved_chunks_count integer not null default 0
    check (retrieved_chunks_count >= 0),
  evidence_status text
    check (
      evidence_status is null
      or evidence_status in ('grounded', 'partial', 'insufficient_evidence', 'error')
    ),
  model_version text,
  embedding_model text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_assistant_messages_conversation_created
  on public.assistant_messages (conversation_id, created_at asc);

create index if not exists idx_assistant_messages_org_created
  on public.assistant_messages (organization_id, created_at desc);

-- ------------------------------------------------------------------------------
-- 5. Row Level Security (Strict Org Membership + Owning-User Isolation)
-- ------------------------------------------------------------------------------
alter table public.assistant_conversations enable row level security;
alter table public.assistant_messages enable row level security;

-- assistant_conversations
drop policy if exists "assistant_conversations_owner_select" on public.assistant_conversations;
create policy "assistant_conversations_owner_select"
  on public.assistant_conversations for select
  to authenticated
  using (public.is_org_member(organization_id) and user_id = auth.uid());

drop policy if exists "assistant_conversations_owner_insert" on public.assistant_conversations;
create policy "assistant_conversations_owner_insert"
  on public.assistant_conversations for insert
  to authenticated
  with check (public.is_org_member(organization_id) and user_id = auth.uid());

drop policy if exists "assistant_conversations_owner_update" on public.assistant_conversations;
create policy "assistant_conversations_owner_update"
  on public.assistant_conversations for update
  to authenticated
  using (public.is_org_member(organization_id) and user_id = auth.uid())
  with check (public.is_org_member(organization_id) and user_id = auth.uid());

drop policy if exists "assistant_conversations_owner_delete" on public.assistant_conversations;
create policy "assistant_conversations_owner_delete"
  on public.assistant_conversations for delete
  to authenticated
  using (public.is_org_member(organization_id) and user_id = auth.uid());

-- assistant_messages
drop policy if exists "assistant_messages_owner_select" on public.assistant_messages;
create policy "assistant_messages_owner_select"
  on public.assistant_messages for select
  to authenticated
  using (
    public.is_org_member(organization_id)
    and exists (
      select 1
      from public.assistant_conversations ac
      where ac.id = assistant_messages.conversation_id
        and ac.organization_id = assistant_messages.organization_id
        and ac.user_id = auth.uid()
    )
  );

drop policy if exists "assistant_messages_owner_insert" on public.assistant_messages;
create policy "assistant_messages_owner_insert"
  on public.assistant_messages for insert
  to authenticated
  with check (
    public.is_org_member(organization_id)
    and exists (
      select 1
      from public.assistant_conversations ac
      where ac.id = assistant_messages.conversation_id
        and ac.organization_id = assistant_messages.organization_id
        and ac.user_id = auth.uid()
    )
  );

drop policy if exists "assistant_messages_owner_update" on public.assistant_messages;
create policy "assistant_messages_owner_update"
  on public.assistant_messages for update
  to authenticated
  using (
    public.is_org_member(organization_id)
    and exists (
      select 1
      from public.assistant_conversations ac
      where ac.id = assistant_messages.conversation_id
        and ac.organization_id = assistant_messages.organization_id
        and ac.user_id = auth.uid()
    )
  )
  with check (
    public.is_org_member(organization_id)
    and exists (
      select 1
      from public.assistant_conversations ac
      where ac.id = assistant_messages.conversation_id
        and ac.organization_id = assistant_messages.organization_id
        and ac.user_id = auth.uid()
    )
  );

drop policy if exists "assistant_messages_owner_delete" on public.assistant_messages;
create policy "assistant_messages_owner_delete"
  on public.assistant_messages for delete
  to authenticated
  using (
    public.is_org_member(organization_id)
    and exists (
      select 1
      from public.assistant_conversations ac
      where ac.id = assistant_messages.conversation_id
        and ac.organization_id = assistant_messages.organization_id
        and ac.user_id = auth.uid()
    )
  );

commit;
