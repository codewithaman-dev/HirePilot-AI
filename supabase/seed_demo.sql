-- ==============================================================================
-- HirePilot AI - OPTIONAL DEMO DATA ONLY
-- ==============================================================================
-- WARNING:
--   * THIS FILE CONTAINS SYNTHETIC DEMO DATA FOR LOCAL TESTING ONLY.
--   * NEVER AUTO-LOAD OR EXECUTE THIS SCRIPT IN A PRODUCTION ENVIRONMENT.
--   * All candidate entries intentionally omit protected/sensitive attributes.
--   * Uses fixed deterministic UUIDs with ON CONFLICT DO NOTHING for idempotency.
-- ==============================================================================

-- Demo Organization
insert into public.organizations (id, name, slug, organization_type, team_size)
values (
  '11111111-1111-4111-8111-111111111111',
  'Northstar Labs (Demo)',
  'northstar-labs-demo',
  'Startup',
  '11-50'
)
on conflict (id) do nothing;

-- Optional: Link an existing Supabase Auth user (replace <AUTH_USER_UUID> and email)
-- insert into public.profiles (id, email, full_name, role_in_organization, onboarding_completed, onboarding_completed_at, default_organization_id)
-- values (
--   '<AUTH_USER_UUID>',
--   'recruiter@demo.hirepilot.local',
--   'Demo Recruiter',
--   'Founder / Executive',
--   true,
--   now(),
--   '11111111-1111-4111-8111-111111111111'
-- )
-- on conflict (id) do nothing;
--
-- insert into public.organization_members (organization_id, user_id, role, status)
-- values (
--   '11111111-1111-4111-8111-111111111111',
--   '<AUTH_USER_UUID>',
--   'owner',
--   'active'
-- )
-- on conflict (organization_id, user_id) do nothing;

-- Demo Job
insert into public.jobs (
  id,
  organization_id,
  title,
  department,
  location,
  employment_type,
  description_text,
  requirements_json,
  rubric_json,
  status
)
values (
  '22222222-2222-4222-8222-222222222221',
  '11111111-1111-4111-8111-111111111111',
  'Senior Backend Engineer (Python / FastAPI)',
  'Platform Engineering',
  'Remote (US/EU)',
  'full_time',
  'Design and operate multi-tenant APIs, vector retrieval pipelines, and auditable AI workflows.',
  '{
    "must_have": ["Python 3.11+", "FastAPI", "PostgreSQL", "API security"],
    "nice_to_have": ["pgvector", "LangGraph", "Docker"]
  }'::jsonb,
  '{
    "weights": {
      "backend_architecture": 0.40,
      "data_and_vector_systems": 0.30,
      "security_and_testing": 0.30
    }
  }'::jsonb,
  'open'
)
on conflict (id) do nothing;

-- Demo Candidates (strictly job-relevant fields only)
insert into public.candidates (
  id,
  organization_id,
  full_name,
  email,
  location,
  current_title,
  years_experience,
  pipeline_stage,
  skills,
  education,
  work_history,
  summary,
  source
)
values
  (
    '33333333-3333-4333-8333-333333333331',
    '11111111-1111-4111-8111-111111111111',
    'Elena Rostova',
    'elena.rostova@demo.hirepilot.local',
    'Austin, TX',
    'Staff Backend Engineer',
    7.5,
    'matched',
    '["Python", "FastAPI", "PostgreSQL", "pgvector", "Docker", "Pytest"]'::jsonb,
    '[{"degree": "B.S. Computer Science", "institution": "State University", "year": 2018}]'::jsonb,
    '[{"company": "CloudScale Systems", "title": "Staff Backend Engineer", "years": "2022-2026"}]'::jsonb,
    'Backend engineer focused on multi-tenant PostgreSQL architectures and async Python APIs.',
    'demo_seed'
  ),
  (
    '33333333-3333-4333-8333-333333333332',
    '11111111-1111-4111-8111-111111111111',
    'Marcus Chen',
    'marcus.chen@demo.hirepilot.local',
    'Seattle, WA',
    'Senior Python Developer',
    5.0,
    'new',
    '["Python", "FastAPI", "SQLAlchemy", "Redis", "Kubernetes"]'::jsonb,
    '[{"degree": "M.S. Software Engineering", "institution": "Pacific Tech", "year": 2020}]'::jsonb,
    '[{"company": "FinLedger Corp", "title": "Senior Python Developer", "years": "2021-2026"}]'::jsonb,
    'Experienced API engineer building low-latency data ingestion and compliance services.',
    'demo_seed'
  )
on conflict (id) do nothing;

-- Demo Candidate Job Match
insert into public.candidate_job_matches (
  id,
  organization_id,
  job_id,
  candidate_id,
  overall_score,
  rubric_breakdown,
  evidence_citations,
  limitations,
  model_version
)
values (
  '44444444-4444-4444-8444-444444444441',
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222221',
  '33333333-3333-4333-8333-333333333331',
  89.50,
  '{"backend_architecture": 92, "data_and_vector_systems": 90, "security_and_testing": 86}'::jsonb,
  '[{"source": "candidate_profile", "excerpt": "7.5 years Python/FastAPI and multi-tenant PostgreSQL/pgvector experience."}]'::jsonb,
  'Synthetic demo record; no uploaded resume document attached yet.',
  'demo-rubric-v1'
)
on conflict (id) do nothing;

-- Demo Pending Approval Request
insert into public.approval_requests (
  id,
  organization_id,
  action_type,
  target_entity_type,
  target_entity_id,
  payload,
  rationale,
  status
)
values (
  '55555555-5555-4555-8555-555555555551',
  '11111111-1111-4111-8111-111111111111',
  'schedule_interview',
  'candidate',
  '33333333-3333-4333-8333-333333333331',
  '{"job_id": "22222222-2222-4222-8222-222222222221", "interview_type": "technical_screen"}'::jsonb,
  'High rubric alignment (89.50) across FastAPI, PostgreSQL, and pgvector requirements.',
  'pending'
)
on conflict (id) do nothing;

-- Demo Audit Log Entry
insert into public.audit_logs (
  id,
  organization_id,
  actor_id,
  actor_type,
  action,
  entity_type,
  entity_id,
  details
)
values (
  '66666666-6666-4666-8666-666666666661',
  '11111111-1111-4111-8111-111111111111',
  null,
  'system',
  'demo.seed.loaded',
  'organization',
  '11111111-1111-4111-8111-111111111111',
  '{"note": "Optional demo dataset inserted for local verification"}'::jsonb
)
on conflict (id) do nothing;
